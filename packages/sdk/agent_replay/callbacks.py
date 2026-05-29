"""ReplayCallbackHandler – captures granular LLM/tool events within a super-step.

Records individual LLM calls, tool invocations, and their outputs to the
``events`` table in the same SQLite database the checkpointer uses.  This
gives the dashboard richer detail *within* each graph step.

Usage::

    from agent_replay import ReplayCheckpointer
    from agent_replay.callbacks import ReplayCallbackHandler

    cp = ReplayCheckpointer()
    handler = ReplayCallbackHandler(cp.db_path)

    graph.invoke(input, config={"callbacks": [handler], ...})
"""

from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from typing import Any, Sequence
from uuid import UUID

from langchain_core.callbacks import BaseCallbackHandler
from langchain_core.outputs import LLMResult

from agent_replay.schema import get_connection


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _safe(obj: Any) -> Any:
    """Best-effort JSON-safe representation."""
    if obj is None or isinstance(obj, (bool, int, float, str)):
        return obj
    if isinstance(obj, dict):
        return {str(k): _safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_safe(v) for v in obj]
    if hasattr(obj, "content") and hasattr(obj, "type"):
        return {"type": getattr(obj, "type", "?"), "content": str(getattr(obj, "content", ""))[:500]}
    try:
        if hasattr(obj, "dict"):
            return _safe(obj.dict())
    except Exception:
        pass
    return str(obj)[:1000]


class ReplayCallbackHandler(BaseCallbackHandler):
    """Records LLM/tool lifecycle events to the agent-replay SQLite database."""

    name = "agent_replay"

    def __init__(self, db_path: str) -> None:
        super().__init__()
        self.db_path = db_path
        self._conn = get_connection(db_path)
        self._lock = threading.Lock()
        self._thread_id: str | None = None

    def _record(self, event_type: str, run_id: UUID, data: dict[str, Any]) -> None:
        blob = json.dumps(_safe(data)).encode("utf-8")
        with self._lock:
            cur = self._conn.cursor()
            try:
                cur.execute(
                    "INSERT OR IGNORE INTO events (id, thread_id, checkpoint_id, event_type, data, timestamp) "
                    "VALUES (?, ?, ?, ?, ?, ?)",
                    (str(run_id) + ":" + event_type, self._thread_id or "", None, event_type, blob, _now_iso()),
                )
                self._conn.commit()
            finally:
                cur.close()

    # -- LLM events -------------------------------------------------------

    def on_llm_start(
        self,
        serialized: dict[str, Any],
        prompts: list[str],
        *,
        run_id: UUID,
        parent_run_id: UUID | None = None,
        tags: list[str] | None = None,
        metadata: dict[str, Any] | None = None,
        **kwargs: Any,
    ) -> None:
        self._thread_id = (metadata or {}).get("thread_id", self._thread_id)
        self._record("llm_start", run_id, {
            "model": serialized.get("id", [])[-1:],
            "prompts_preview": [p[:200] for p in prompts[:3]],
        })

    def on_chat_model_start(
        self,
        serialized: dict[str, Any],
        messages: list[list[Any]],
        *,
        run_id: UUID,
        parent_run_id: UUID | None = None,
        tags: list[str] | None = None,
        metadata: dict[str, Any] | None = None,
        **kwargs: Any,
    ) -> None:
        self._thread_id = (metadata or {}).get("thread_id", self._thread_id)
        self._record("llm_start", run_id, {
            "model": serialized.get("id", [])[-1:],
            "message_count": sum(len(batch) for batch in messages),
        })

    def on_llm_end(
        self,
        response: LLMResult,
        *,
        run_id: UUID,
        parent_run_id: UUID | None = None,
        tags: list[str] | None = None,
        **kwargs: Any,
    ) -> None:
        generations = []
        for gen_list in (response.generations or []):
            for gen in gen_list:
                generations.append(str(gen.text)[:300] if hasattr(gen, "text") else str(gen)[:300])
        self._record("llm_end", run_id, {
            "generations_preview": generations[:3],
            "token_usage": _safe(response.llm_output) if response.llm_output else None,
        })

    def on_llm_error(
        self,
        error: BaseException,
        *,
        run_id: UUID,
        parent_run_id: UUID | None = None,
        tags: list[str] | None = None,
        **kwargs: Any,
    ) -> None:
        self._record("llm_error", run_id, {"error": str(error)[:500]})

    # -- Tool events -------------------------------------------------------

    def on_tool_start(
        self,
        serialized: dict[str, Any],
        input_str: str,
        *,
        run_id: UUID,
        parent_run_id: UUID | None = None,
        tags: list[str] | None = None,
        metadata: dict[str, Any] | None = None,
        inputs: dict[str, Any] | None = None,
        **kwargs: Any,
    ) -> None:
        self._record("tool_start", run_id, {
            "tool": serialized.get("name", "unknown"),
            "input_preview": input_str[:300],
        })

    def on_tool_end(
        self,
        output: Any,
        *,
        run_id: UUID,
        parent_run_id: UUID | None = None,
        **kwargs: Any,
    ) -> None:
        self._record("tool_end", run_id, {"output_preview": str(output)[:500]})

    def on_tool_error(
        self,
        error: BaseException,
        *,
        run_id: UUID,
        parent_run_id: UUID | None = None,
        **kwargs: Any,
    ) -> None:
        self._record("tool_error", run_id, {"error": str(error)[:500]})
