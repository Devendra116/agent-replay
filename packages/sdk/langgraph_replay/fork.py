"""ForkManager -- data-level forking via direct SQLite checkpoint copy.

Creates a new thread by duplicating an existing checkpoint record, giving
it a fresh checkpoint_id and thread_id.  The dashboard and SDK both use
this so they can fork without needing a reference to the compiled graph.
"""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from datetime import datetime, timezone
from typing import Any

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import uuid6

from langgraph_replay.schema import get_connection


class ForkManager:
    """Creates forks from existing checkpoints at the SQLite data level."""

    def __init__(self, db_path: str, conn: sqlite3.Connection | None = None) -> None:
        self.db_path = db_path
        self._conn = conn or get_connection(db_path)
        self._lock = threading.Lock()

    def fork(
        self,
        source_thread: str,
        checkpoint_id: str,
        new_thread_id: str | None = None,
        checkpoint_ns: str = "",
        thread_type: str = "branch",
        display_name: str | None = None,
        parent_id: str | None = None,
    ) -> RunnableConfig:
        """Fork from a checkpoint, creating a new thread.

        Copies the checkpoint row to a new (thread_id, checkpoint_id) and
        records the relationship in the ``threads`` table.  The caller can
        then resume execution by invoking their graph with the returned
        config.

        Returns:
            A ``RunnableConfig`` whose ``configurable`` dict points at the
            new thread's initial checkpoint.
        """
        new_thread_id = new_thread_id or f"{source_thread}-fork-{uuid6()!s}"
        new_checkpoint_id = str(uuid6())
        now = datetime.now(timezone.utc).isoformat()

        with self._lock:
            cur = self._conn.cursor()
            try:
                cur.execute(
                    "SELECT type, checkpoint, metadata "
                    "FROM checkpoints "
                    "WHERE thread_id = ? AND checkpoint_ns = ? AND checkpoint_id = ?",
                    (source_thread, checkpoint_ns, checkpoint_id),
                )
                row = cur.fetchone()
                if row is None:
                    raise ValueError(
                        f"Checkpoint not found: thread={source_thread}, "
                        f"ns={checkpoint_ns}, id={checkpoint_id}"
                    )

                cp_type = row["type"]
                cp_blob = row["checkpoint"]
                orig_meta: dict[str, Any] = json.loads(row["metadata"])

                forked_from_step = orig_meta.get("step")
                fork_meta = {
                    **orig_meta,
                    "source": "fork",
                    "step": 0,
                    "parents": {checkpoint_ns: checkpoint_id},
                    "forked_from_thread": source_thread,
                    "forked_from_checkpoint": checkpoint_id,
                }
                if forked_from_step is not None:
                    fork_meta["forked_from_step"] = forked_from_step
                meta_blob = json.dumps(fork_meta).encode("utf-8")

                effective_parent = parent_id or source_thread
                cur.execute(
                    "INSERT INTO threads "
                    "(thread_id, parent_id, thread_type, source_checkpoint_id, display_name, created_at) "
                    "VALUES (?, ?, ?, ?, ?, ?)",
                    (new_thread_id, effective_parent, thread_type, checkpoint_id, display_name, now),
                )

                # Insert forked checkpoint (no parent in the new thread)
                cur.execute(
                    "INSERT INTO checkpoints "
                    "(thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id, "
                    "type, checkpoint, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (
                        new_thread_id,
                        checkpoint_ns,
                        new_checkpoint_id,
                        None,
                        cp_type,
                        cp_blob,
                        meta_blob,
                    ),
                )

                # Copy replay_meta for the source checkpoint
                cur.execute(
                    "SELECT wall_clock_ms, node_name, step_index FROM replay_meta "
                    "WHERE thread_id = ? AND checkpoint_ns = ? AND checkpoint_id = ?",
                    (source_thread, checkpoint_ns, checkpoint_id),
                )
                meta_row = cur.fetchone()
                if meta_row:
                    branch_start_ms = time.time() * 1000
                    cur.execute(
                        "INSERT OR REPLACE INTO replay_meta "
                        "(thread_id, checkpoint_ns, checkpoint_id, wall_clock_ms, "
                        "node_name, step_index) VALUES (?, ?, ?, ?, ?, ?)",
                        (
                            new_thread_id,
                            checkpoint_ns,
                            new_checkpoint_id,
                            branch_start_ms,
                            meta_row["node_name"] or "fork",
                            0,
                        ),
                    )

                self._conn.commit()
            except BaseException:
                self._conn.rollback()
                raise
            finally:
                cur.close()

        return {
            "configurable": {
                "thread_id": new_thread_id,
                "checkpoint_ns": checkpoint_ns,
                "checkpoint_id": new_checkpoint_id,
            }
        }

    def list_children(
        self, thread_id: str, thread_type: str | None = None,
    ) -> list[dict[str, Any]]:
        """Return child threads of *thread_id*, optionally filtered by type."""
        with self._lock:
            cur = self._conn.cursor()
            try:
                if thread_type:
                    cur.execute(
                        "SELECT thread_id, parent_id, thread_type, source_checkpoint_id, "
                        "display_name, created_at FROM threads "
                        "WHERE parent_id = ? AND thread_type = ? ORDER BY created_at",
                        (thread_id, thread_type),
                    )
                else:
                    cur.execute(
                        "SELECT thread_id, parent_id, thread_type, source_checkpoint_id, "
                        "display_name, created_at FROM threads "
                        "WHERE parent_id = ? ORDER BY created_at",
                        (thread_id,),
                    )
                return [dict(r) for r in cur.fetchall()]
            finally:
                cur.close()

    def list_branches(self, thread_id: str) -> list[dict[str, Any]]:
        """Return all branches that originate from *thread_id*."""
        return self.list_children(thread_id, thread_type="branch")

    def list_all_branches(self) -> list[dict[str, Any]]:
        """Return every branch record in the database."""
        with self._lock:
            cur = self._conn.cursor()
            try:
                cur.execute(
                    "SELECT thread_id, parent_id, thread_type, source_checkpoint_id, "
                    "display_name, created_at FROM threads "
                    "WHERE thread_type = 'branch' AND parent_id IS NOT NULL "
                    "ORDER BY created_at"
                )
                return [dict(r) for r in cur.fetchall()]
            finally:
                cur.close()
