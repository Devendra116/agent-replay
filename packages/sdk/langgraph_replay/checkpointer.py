"""ReplayCheckpointer – drop-in LangGraph checkpointer backed by SQLite.

Stores standard LangGraph checkpoint data alongside replay-specific metadata
(wall-clock timing, step index, node name) in a single SQLite database with
WAL mode for safe concurrent access between the agent process and the
dashboard viewer.
"""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from collections.abc import AsyncIterator, Iterator, Sequence
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import (
    WRITES_IDX_MAP,
    BaseCheckpointSaver,
    ChannelVersions,
    Checkpoint,
    CheckpointMetadata,
    CheckpointTuple,
    get_checkpoint_id,
    get_checkpoint_metadata,
)
from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer

from langgraph_replay.schema import get_connection

_DEFAULT_DB = "replay.db"


class ReplayCheckpointer(BaseCheckpointSaver[int]):
    """SQLite-backed LangGraph checkpointer with replay metadata.

    Usage::

        from langgraph_replay import ReplayCheckpointer

        checkpointer = ReplayCheckpointer()          # ./replay.db
        graph = workflow.compile(checkpointer=checkpointer)
        graph.invoke({"messages": [...]}, {"configurable": {"thread_id": "t1"}})
    """

    db_path: str
    _conn: sqlite3.Connection
    _lock: threading.Lock

    def __init__(
        self,
        db_path: str | Path = _DEFAULT_DB,
        *,
        serde: JsonPlusSerializer | None = None,
    ) -> None:
        super().__init__(serde=serde or JsonPlusSerializer())
        self.db_path = str(db_path)
        self._conn = get_connection(self.db_path)
        self._lock = threading.Lock()

    @contextmanager
    def _cursor(self):
        with self._lock:
            cur = self._conn.cursor()
            try:
                yield cur
                self._conn.commit()
            except BaseException:
                self._conn.rollback()
                raise
            finally:
                cur.close()

    # ------------------------------------------------------------------
    # get_tuple / aget_tuple
    # ------------------------------------------------------------------

    def get_tuple(self, config: RunnableConfig) -> CheckpointTuple | None:
        thread_id: str = config["configurable"]["thread_id"]
        checkpoint_ns: str = config["configurable"].get("checkpoint_ns", "")
        checkpoint_id = get_checkpoint_id(config)

        with self._cursor() as cur:
            if checkpoint_id:
                cur.execute(
                    "SELECT checkpoint_id, parent_checkpoint_id, type, checkpoint, metadata "
                    "FROM checkpoints "
                    "WHERE thread_id = ? AND checkpoint_ns = ? AND checkpoint_id = ?",
                    (thread_id, checkpoint_ns, checkpoint_id),
                )
            else:
                cur.execute(
                    "SELECT checkpoint_id, parent_checkpoint_id, type, checkpoint, metadata "
                    "FROM checkpoints "
                    "WHERE thread_id = ? AND checkpoint_ns = ? "
                    "ORDER BY checkpoint_id DESC LIMIT 1",
                    (thread_id, checkpoint_ns),
                )
            row = cur.fetchone()
            if row is None:
                return None

            cid = row["checkpoint_id"]
            parent_cid = row["parent_checkpoint_id"]
            cp_type = row["type"]
            cp_blob = row["checkpoint"]
            meta_blob = row["metadata"]

            # Load pending writes for this checkpoint
            cur.execute(
                "SELECT task_id, channel, type, value FROM writes "
                "WHERE thread_id = ? AND checkpoint_ns = ? AND checkpoint_id = ? "
                "ORDER BY task_id, idx",
                (thread_id, checkpoint_ns, cid),
            )
            writes_rows = cur.fetchall()

        checkpoint: Checkpoint = self.serde.loads_typed((cp_type, cp_blob))
        metadata: CheckpointMetadata = json.loads(meta_blob)
        pending_writes = [
            (
                w["task_id"],
                w["channel"],
                self.serde.loads_typed((w["type"], w["value"])) if w["value"] else None,
            )
            for w in writes_rows
        ]

        resolved_config: RunnableConfig = {
            "configurable": {
                "thread_id": thread_id,
                "checkpoint_ns": checkpoint_ns,
                "checkpoint_id": cid,
            }
        }
        parent_config: RunnableConfig | None = (
            {
                "configurable": {
                    "thread_id": thread_id,
                    "checkpoint_ns": checkpoint_ns,
                    "checkpoint_id": parent_cid,
                }
            }
            if parent_cid
            else None
        )

        return CheckpointTuple(
            config=resolved_config,
            checkpoint=checkpoint,
            metadata=metadata,
            parent_config=parent_config,
            pending_writes=pending_writes,
        )

    async def aget_tuple(self, config: RunnableConfig) -> CheckpointTuple | None:
        return self.get_tuple(config)

    # ------------------------------------------------------------------
    # list / alist
    # ------------------------------------------------------------------

    def list(
        self,
        config: RunnableConfig | None,
        *,
        filter: dict[str, Any] | None = None,
        before: RunnableConfig | None = None,
        limit: int | None = None,
    ) -> Iterator[CheckpointTuple]:
        where_clauses: list[str] = []
        params: list[Any] = []

        if config is not None:
            thread_id = config["configurable"]["thread_id"]
            where_clauses.append("thread_id = ?")
            params.append(thread_id)
            checkpoint_ns = config["configurable"].get("checkpoint_ns")
            if checkpoint_ns is not None:
                where_clauses.append("checkpoint_ns = ?")
                params.append(checkpoint_ns)
            config_cid = get_checkpoint_id(config)
            if config_cid:
                where_clauses.append("checkpoint_id = ?")
                params.append(config_cid)

        if before is not None:
            before_cid = get_checkpoint_id(before)
            if before_cid:
                where_clauses.append("checkpoint_id < ?")
                params.append(before_cid)

        where_sql = (" WHERE " + " AND ".join(where_clauses)) if where_clauses else ""
        query = (
            "SELECT thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id, "
            "type, checkpoint, metadata FROM checkpoints"
            + where_sql
            + " ORDER BY checkpoint_id DESC"
        )
        if limit is not None:
            query += " LIMIT ?"
            params.append(limit)

        with self._cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()

        for row in rows:
            meta: CheckpointMetadata = json.loads(row["metadata"])
            if filter and not all(
                meta.get(k) == v for k, v in filter.items()
            ):
                continue

            tid = row["thread_id"]
            cns = row["checkpoint_ns"]
            cid = row["checkpoint_id"]
            parent_cid = row["parent_checkpoint_id"]
            checkpoint: Checkpoint = self.serde.loads_typed(
                (row["type"], row["checkpoint"])
            )

            with self._cursor() as cur:
                cur.execute(
                    "SELECT task_id, channel, type, value FROM writes "
                    "WHERE thread_id = ? AND checkpoint_ns = ? AND checkpoint_id = ?",
                    (tid, cns, cid),
                )
                writes_rows = cur.fetchall()

            pending_writes = [
                (
                    w["task_id"],
                    w["channel"],
                    self.serde.loads_typed((w["type"], w["value"])) if w["value"] else None,
                )
                for w in writes_rows
            ]

            yield CheckpointTuple(
                config={
                    "configurable": {
                        "thread_id": tid,
                        "checkpoint_ns": cns,
                        "checkpoint_id": cid,
                    }
                },
                checkpoint=checkpoint,
                metadata=meta,
                parent_config=(
                    {
                        "configurable": {
                            "thread_id": tid,
                            "checkpoint_ns": cns,
                            "checkpoint_id": parent_cid,
                        }
                    }
                    if parent_cid
                    else None
                ),
                pending_writes=pending_writes,
            )

    async def alist(
        self,
        config: RunnableConfig | None,
        *,
        filter: dict[str, Any] | None = None,
        before: RunnableConfig | None = None,
        limit: int | None = None,
    ) -> AsyncIterator[CheckpointTuple]:
        for item in self.list(config, filter=filter, before=before, limit=limit):
            yield item

    # ------------------------------------------------------------------
    # put / aput
    # ------------------------------------------------------------------

    def put(
        self,
        config: RunnableConfig,
        checkpoint: Checkpoint,
        metadata: CheckpointMetadata,
        new_versions: ChannelVersions,
    ) -> RunnableConfig:
        thread_id = config["configurable"]["thread_id"]
        checkpoint_ns = config["configurable"].get("checkpoint_ns", "")
        parent_checkpoint_id = config["configurable"].get("checkpoint_id")

        cp_type, cp_blob = self.serde.dumps_typed(checkpoint)
        meta_blob = json.dumps(
            get_checkpoint_metadata(config, metadata)
        ).encode("utf-8")

        step = metadata.get("step", -1)
        source = metadata.get("source", "")
        wall_ms = time.time() * 1000

        with self._cursor() as cur:
            cur.execute(
                "INSERT OR IGNORE INTO threads (thread_id, thread_type, created_at) "
                "VALUES (?, 'workflow', ?)",
                (thread_id, datetime.now(timezone.utc).isoformat()),
            )
            cur.execute(
                "INSERT OR REPLACE INTO checkpoints "
                "(thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id, type, checkpoint, metadata) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    thread_id,
                    checkpoint_ns,
                    checkpoint["id"],
                    parent_checkpoint_id,
                    cp_type,
                    cp_blob,
                    meta_blob,
                ),
            )
            cur.execute(
                "INSERT OR REPLACE INTO replay_meta "
                "(thread_id, checkpoint_ns, checkpoint_id, wall_clock_ms, node_name, step_index) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (
                    thread_id,
                    checkpoint_ns,
                    checkpoint["id"],
                    wall_ms,
                    source,
                    step,
                ),
            )

        return {
            "configurable": {
                "thread_id": thread_id,
                "checkpoint_ns": checkpoint_ns,
                "checkpoint_id": checkpoint["id"],
            }
        }

    async def aput(
        self,
        config: RunnableConfig,
        checkpoint: Checkpoint,
        metadata: CheckpointMetadata,
        new_versions: ChannelVersions,
    ) -> RunnableConfig:
        return self.put(config, checkpoint, metadata, new_versions)

    # ------------------------------------------------------------------
    # put_writes / aput_writes
    # ------------------------------------------------------------------

    def put_writes(
        self,
        config: RunnableConfig,
        writes: Sequence[tuple[str, Any]],
        task_id: str,
        task_path: str = "",
    ) -> None:
        thread_id = config["configurable"]["thread_id"]
        checkpoint_ns = config["configurable"].get("checkpoint_ns", "")
        checkpoint_id = config["configurable"]["checkpoint_id"]

        with self._cursor() as cur:
            for idx, (channel, value) in enumerate(writes):
                mapped_idx = WRITES_IDX_MAP.get(channel, idx)
                w_type, w_blob = self.serde.dumps_typed(value)

                if mapped_idx >= 0:
                    cur.execute(
                        "INSERT OR IGNORE INTO writes "
                        "(thread_id, checkpoint_ns, checkpoint_id, task_id, idx, channel, type, value, task_path) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (
                            thread_id,
                            checkpoint_ns,
                            checkpoint_id,
                            task_id,
                            mapped_idx,
                            channel,
                            w_type,
                            w_blob,
                            task_path,
                        ),
                    )
                else:
                    cur.execute(
                        "INSERT OR REPLACE INTO writes "
                        "(thread_id, checkpoint_ns, checkpoint_id, task_id, idx, channel, type, value, task_path) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (
                            thread_id,
                            checkpoint_ns,
                            checkpoint_id,
                            task_id,
                            mapped_idx,
                            channel,
                            w_type,
                            w_blob,
                            task_path,
                        ),
                    )

    async def aput_writes(
        self,
        config: RunnableConfig,
        writes: Sequence[tuple[str, Any]],
        task_id: str,
        task_path: str = "",
    ) -> None:
        return self.put_writes(config, writes, task_id, task_path)

    # ------------------------------------------------------------------
    # delete_thread / adelete_thread
    # ------------------------------------------------------------------

    def delete_thread(self, thread_id: str) -> None:
        with self._cursor() as cur:
            cur.execute("DELETE FROM replay_meta WHERE thread_id = ?", (thread_id,))
            cur.execute("DELETE FROM events WHERE thread_id = ?", (thread_id,))
            cur.execute("DELETE FROM writes WHERE thread_id = ?", (thread_id,))
            cur.execute("DELETE FROM checkpoints WHERE thread_id = ?", (thread_id,))
            cur.execute("DELETE FROM executions WHERE thread_id = ?", (thread_id,))
            cur.execute("UPDATE threads SET parent_id = NULL WHERE parent_id = ?", (thread_id,))
            cur.execute("DELETE FROM threads WHERE thread_id = ?", (thread_id,))

    async def adelete_thread(self, thread_id: str) -> None:
        return self.delete_thread(thread_id)
