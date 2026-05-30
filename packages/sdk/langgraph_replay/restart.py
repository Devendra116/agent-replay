"""RestartEngine -- restart a workflow from any checkpoint with current code.

The core primitive for the replay execution engine.  Takes a recorded
thread, picks a checkpoint (by step index, checkpoint ID, or "last"),
forks from it, and re-executes the graph with the current code.

Usage::

    from langgraph_replay.restart import RestartEngine

    engine = RestartEngine("replay.db", compiled_graph)
    result = engine.restart("chat-1", from_step=6)
    print(result.status, result.new_thread_id)
"""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from langgraph.checkpoint.base import uuid6
from langgraph.graph.state import CompiledStateGraph

from langgraph_replay.callbacks import ReplayCallbackHandler
from langgraph_replay.fork import ForkManager
from langgraph_replay.labels import get_label
from langgraph_replay.schema import get_connection


@dataclass
class RestartResult:
    """Result of a restart operation."""

    new_thread_id: str
    source_thread_id: str
    source_step: int
    source_checkpoint_id: str
    status: str  # "completed", "failed", "no_op"
    steps_executed: int = 0
    error: str | None = None
    result: dict[str, Any] | None = None
    execution_id: str | None = None


class RestartEngine:
    """Restart a workflow from any recorded checkpoint."""

    def __init__(
        self,
        db_path: str,
        graph: CompiledStateGraph,
        conn: sqlite3.Connection | None = None,
    ) -> None:
        self.db_path = db_path
        self.graph = graph
        self._conn = conn or get_connection(db_path)
        self._fork_mgr = ForkManager(db_path, conn=self._conn)

    def _find_root_workflow(self, thread_id: str) -> str:
        """Walk up the parent chain to find the root workflow thread."""
        cur = self._conn.cursor()
        try:
            visited: set[str] = set()
            current = thread_id
            while current:
                if current in visited:
                    break
                visited.add(current)
                cur.execute(
                    "SELECT parent_id, thread_type FROM threads WHERE thread_id = ?",
                    (current,),
                )
                row = cur.fetchone()
                if row is None:
                    break
                if row["thread_type"] == "workflow":
                    return current
                if row["parent_id"] is None:
                    break
                current = row["parent_id"]
            return thread_id
        finally:
            cur.close()

    def _list_steps(self, thread_id: str) -> list[dict[str, Any]]:
        """Return checkpoints for a thread, ordered by checkpoint_id ASC."""
        cur = self._conn.cursor()
        try:
            cur.execute(
                "SELECT c.checkpoint_id, c.metadata, "
                "r.step_index, r.node_name "
                "FROM checkpoints c "
                "LEFT JOIN replay_meta r ON "
                "  c.thread_id = r.thread_id AND c.checkpoint_ns = r.checkpoint_ns "
                "  AND c.checkpoint_id = r.checkpoint_id "
                "WHERE c.thread_id = ? AND c.checkpoint_ns = '' "
                "ORDER BY c.checkpoint_id ASC",
                (thread_id,),
            )
            return [dict(r) for r in cur.fetchall()]
        finally:
            cur.close()

    def _checkpoint_count(self, thread_id: str) -> int:
        cur = self._conn.cursor()
        try:
            cur.execute(
                "SELECT COUNT(*) as cnt FROM checkpoints WHERE thread_id = ?",
                (thread_id,),
            )
            return int(cur.fetchone()["cnt"])
        finally:
            cur.close()

    def _load_checkpoint_state(self, thread_id: str, checkpoint_id: str) -> dict[str, Any]:
        """Load full state from a checkpoint for replay input."""
        from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer
        serde = JsonPlusSerializer()

        cur = self._conn.cursor()
        try:
            cur.execute(
                "SELECT type, checkpoint FROM checkpoints "
                "WHERE thread_id = ? AND checkpoint_id = ?",
                (thread_id, checkpoint_id),
            )
            row = cur.fetchone()
        finally:
            cur.close()

        if row is None:
            return {}

        cp = serde.loads_typed((row["type"], row["checkpoint"]))
        return cp.get("channel_values", {})

    def _resolve_checkpoint(
        self,
        thread_id: str,
        *,
        from_step: int | None = None,
        from_checkpoint: str | None = None,
        from_last: bool = False,
    ) -> tuple[str, int]:
        """Resolve a checkpoint ID and step index from the given arguments.

        Returns (checkpoint_id, step_index).
        """
        steps = self._list_steps(thread_id)
        if not steps:
            raise ValueError(f"No checkpoints found for thread {thread_id!r}")

        if from_checkpoint:
            for i, s in enumerate(steps):
                if s["checkpoint_id"] == from_checkpoint:
                    return s["checkpoint_id"], i
            raise ValueError(
                f"Checkpoint {from_checkpoint!r} not found in thread {thread_id!r}"
            )

        if from_last:
            last = steps[-1]
            return last["checkpoint_id"], len(steps) - 1

        if from_step is not None:
            if from_step < 0 or from_step >= len(steps):
                raise ValueError(
                    f"Step {from_step} out of range (thread {thread_id!r} has "
                    f"{len(steps)} steps, valid range: 0..{len(steps) - 1})"
                )
            s = steps[from_step]
            return s["checkpoint_id"], from_step

        return steps[-1]["checkpoint_id"], len(steps) - 1

    def restart(
        self,
        thread_id: str,
        *,
        from_step: int | None = None,
        from_checkpoint: str | None = None,
        from_last: bool = False,
        instruction: str | None = None,
        display_name: str | None = None,
    ) -> RestartResult:
        """Restart a workflow from a checkpoint with the current graph code.

        Args:
            thread_id: Source thread to restart from.
            from_step: Zero-based step index to restart from.
            from_checkpoint: Exact checkpoint ID to restart from.
            from_last: If True, restart from the last checkpoint.
            instruction: Optional new instruction to inject as a user message.
            display_name: Optional display name for the new execution thread.

        Returns:
            RestartResult with execution details.
        """
        checkpoint_id, step_idx = self._resolve_checkpoint(
            thread_id,
            from_step=from_step,
            from_checkpoint=from_checkpoint,
            from_last=from_last,
        )

        source_label = get_label(self._conn, thread_id) or thread_id[:20]
        if not display_name:
            display_name = f"Restart · {source_label} @ step {step_idx}"
            if instruction:
                display_name = f"Restart · {instruction.strip()[:40]}"

        state = self._load_checkpoint_state(thread_id, checkpoint_id)
        messages = state.get("messages", [])
        if not messages:
            steps = self._list_steps(thread_id)
            for s in steps:
                st = self._load_checkpoint_state(thread_id, s["checkpoint_id"])
                msgs = st.get("messages", [])
                if msgs:
                    messages = msgs
                    break

        if instruction and instruction.strip():
            messages = list(messages) + [("user", instruction.strip())]

        input_data: dict[str, Any] = {"messages": messages}

        new_tid = f"{thread_id}-restart-{str(uuid6())}"
        execution_id = str(uuid6())
        now = datetime.now(timezone.utc).isoformat()
        root_parent = self._find_root_workflow(thread_id)

        cur = self._conn.cursor()
        try:
            cur.execute(
                "INSERT INTO threads "
                "(thread_id, parent_id, thread_type, source_checkpoint_id, "
                "display_name, created_at) "
                "VALUES (?, ?, 'execution', ?, ?, ?)",
                (new_tid, root_parent, checkpoint_id, display_name, now),
            )
            cur.execute(
                "INSERT INTO executions "
                "(execution_id, thread_id, status, input_summary, "
                "restart_from_step, source_thread_id, started_at) "
                "VALUES (?, ?, 'running', ?, ?, ?, ?)",
                (
                    execution_id,
                    new_tid,
                    instruction[:200] if instruction else None,
                    step_idx,
                    thread_id,
                    now,
                ),
            )
            self._conn.commit()
        finally:
            cur.close()

        from langgraph_replay.checkpointer import ReplayCheckpointer
        restart_checkpointer = ReplayCheckpointer(db_path=self.db_path)
        replay_handler = ReplayCallbackHandler(self.db_path)

        original_checkpointer = self.graph.checkpointer
        self.graph.checkpointer = restart_checkpointer

        run_config = {
            "configurable": {"thread_id": new_tid},
            "callbacks": [replay_handler],
        }

        count_before = self._checkpoint_count(new_tid)

        try:
            raw_result = self.graph.invoke(input_data, run_config)
        except Exception as exc:
            self._record_completion(
                execution_id, "failed", count_before, count_before,
                error=str(exc)[:500],
            )
            return RestartResult(
                new_thread_id=new_tid,
                source_thread_id=thread_id,
                source_step=step_idx,
                source_checkpoint_id=checkpoint_id,
                status="failed",
                error=str(exc)[:500],
                execution_id=execution_id,
            )
        finally:
            self.graph.checkpointer = original_checkpointer

        count_after = self._checkpoint_count(new_tid)

        has_new_input = bool(instruction and instruction.strip())
        if count_after <= count_before and not has_new_input:
            status = "no_op"
        else:
            status = "completed"

        self._record_completion(
            execution_id, status, count_before, count_after,
        )

        return RestartResult(
            new_thread_id=new_tid,
            source_thread_id=thread_id,
            source_step=step_idx,
            source_checkpoint_id=checkpoint_id,
            status=status,
            steps_executed=max(0, count_after - count_before),
            result=_safe_json(raw_result) if status == "completed" else None,
            execution_id=execution_id,
        )

    def _record_completion(
        self,
        execution_id: str,
        status: str,
        count_before: int,
        count_after: int,
        error: str | None = None,
    ) -> None:
        cur = self._conn.cursor()
        try:
            cur.execute(
                "UPDATE executions SET status = ?, checkpoints_before = ?, "
                "checkpoints_after = ?, error_message = ?, completed_at = ? "
                "WHERE execution_id = ?",
                (
                    status,
                    count_before,
                    count_after,
                    error,
                    datetime.now(timezone.utc).isoformat(),
                    execution_id,
                ),
            )
            self._conn.commit()
        finally:
            cur.close()

    def list_threads(self) -> list[dict[str, Any]]:
        """List all workflow threads available for restart."""
        cur = self._conn.cursor()
        try:
            cur.execute(
                "SELECT thread_id, display_name, created_at FROM threads "
                "WHERE thread_type = 'workflow' ORDER BY created_at"
            )
            rows = [dict(r) for r in cur.fetchall()]
        finally:
            cur.close()

        for row in rows:
            steps = self._list_steps(row["thread_id"])
            row["step_count"] = len(steps)
            if steps:
                last_meta = json.loads(steps[-1]["metadata"])
                row["last_node"] = steps[-1].get("node_name") or last_meta.get("source")
        return rows

    def list_steps(self, thread_id: str) -> list[dict[str, Any]]:
        """List steps for a thread with human-readable info."""
        steps = self._list_steps(thread_id)
        result = []
        for i, s in enumerate(steps):
            meta = json.loads(s["metadata"])
            result.append({
                "index": i,
                "checkpoint_id": s["checkpoint_id"],
                "node_name": s.get("node_name") or meta.get("source", "?"),
                "step": meta.get("step"),
            })
        return result


def _safe_json(obj: Any) -> Any:
    """Best-effort conversion to JSON-serializable form."""
    if obj is None or isinstance(obj, (bool, int, float, str)):
        return obj
    if isinstance(obj, bytes):
        return f"<bytes len={len(obj)}>"
    if isinstance(obj, dict):
        return {str(k): _safe_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_safe_json(v) for v in obj]
    try:
        return str(obj)[:500]
    except Exception:
        return "<unserializable>"
