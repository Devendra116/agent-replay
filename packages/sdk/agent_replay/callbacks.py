"""ReplayCallbackHandler – captures granular LLM/tool events within a super-step.

Records individual LLM calls, tool invocations, and their outputs to the
``events`` table (truncated previews for the dashboard) and the
``recorded_io`` table (full serialized blobs for deterministic replay).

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
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatGeneration, LLMResult

from agent_replay.schema import get_connection


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _safe(obj: Any) -> Any:
    """Best-effort JSON-safe representation (truncated for dashboard display)."""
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


def _serialize_message(msg: Any) -> dict[str, Any]:
    """Serialize a LangChain message to a full dict for replay."""
    if hasattr(msg, "model_dump"):
        return msg.model_dump()
    if hasattr(msg, "dict"):
        return msg.dict()
    if isinstance(msg, dict):
        return msg
    return {"content": str(msg), "type": "unknown"}


def _serialize_messages_batch(messages: list[list[Any]]) -> list[list[dict]]:
    """Serialize a batch of message lists for recording."""
    return [[_serialize_message(m) for m in batch] for batch in messages]


class ReplayCallbackHandler(BaseCallbackHandler):
    """Records LLM/tool lifecycle events to the agent-replay SQLite database.

    Writes to two tables:
    - ``events``: truncated previews for dashboard display (backward compat)
    - ``recorded_io``: full serialized blobs for deterministic replay
    """

    name = "agent_replay"

    def __init__(self, db_path: str) -> None:
        super().__init__()
        self.db_path = db_path
        self._conn = get_connection(db_path)
        self._lock = threading.Lock()
        self._thread_id: str | None = None
        self._step_index: int = -1
        self._llm_call_index: int = 0
        self._tool_call_index: int = 0
        self._current_node: str | None = None

    def _record(self, event_type: str, run_id: UUID, data: dict[str, Any]) -> None:
        """Write truncated event to the events table (dashboard display)."""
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

    def _record_io(
        self,
        call_type: str,
        run_id: UUID,
        data: Any,
        call_index: int,
    ) -> None:
        """Write full serialized blob to the recorded_io table (replay)."""
        blob = json.dumps(data, default=str).encode("utf-8")
        row_id = f"{self._thread_id}:{self._step_index}:{call_type}:{call_index}:{run_id}"
        with self._lock:
            cur = self._conn.cursor()
            try:
                cur.execute(
                    "INSERT OR REPLACE INTO recorded_io "
                    "(id, thread_id, step_index, node_name, call_type, call_index, type, blob, timestamp) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        row_id,
                        self._thread_id or "",
                        self._step_index,
                        self._current_node,
                        call_type,
                        call_index,
                        "json",
                        blob,
                        _now_iso(),
                    ),
                )
                self._conn.commit()
            finally:
                cur.close()

    # -- Chain events (track step index) -----------------------------------

    def on_chain_start(
        self,
        serialized: dict[str, Any],
        inputs: dict[str, Any],
        *,
        run_id: UUID,
        parent_run_id: UUID | None = None,
        tags: list[str] | None = None,
        metadata: dict[str, Any] | None = None,
        **kwargs: Any,
    ) -> None:
        meta = metadata or {}
        if "thread_id" in meta:
            self._thread_id = meta["thread_id"]
        if "langgraph_node" in meta:
            node = meta["langgraph_node"]
            if node != self._current_node:
                self._current_node = node
                self._step_index += 1
                self._llm_call_index = 0
                self._tool_call_index = 0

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
        self._record_io("llm_request", run_id, {
            "model": serialized.get("id", []),
            "prompts": prompts,
        }, self._llm_call_index)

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
        self._record_io("llm_request", run_id, {
            "model": serialized.get("id", []),
            "messages": _serialize_messages_batch(messages),
        }, self._llm_call_index)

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

        full_generations = []
        for gen_list in (response.generations or []):
            for gen in gen_list:
                if isinstance(gen, ChatGeneration) and gen.message:
                    full_generations.append(_serialize_message(gen.message))
                elif hasattr(gen, "text"):
                    full_generations.append({"text": gen.text, "type": "text"})
                else:
                    full_generations.append({"text": str(gen), "type": "unknown"})

        self._record_io("llm_response", run_id, {
            "generations": full_generations,
            "llm_output": _safe(response.llm_output) if response.llm_output else None,
        }, self._llm_call_index)
        self._llm_call_index += 1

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
        self._record_io("llm_error", run_id, {
            "error": str(error),
            "error_type": type(error).__name__,
        }, self._llm_call_index)
        self._llm_call_index += 1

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
        self._record_io("tool_request", run_id, {
            "tool": serialized.get("name", "unknown"),
            "input": input_str,
            "inputs": _safe(inputs) if inputs else None,
        }, self._tool_call_index)

    def on_tool_end(
        self,
        output: Any,
        *,
        run_id: UUID,
        parent_run_id: UUID | None = None,
        **kwargs: Any,
    ) -> None:
        self._record("tool_end", run_id, {"output_preview": str(output)[:500]})
        self._record_io("tool_response", run_id, {
            "output": str(output),
        }, self._tool_call_index)
        self._tool_call_index += 1

    def on_tool_error(
        self,
        error: BaseException,
        *,
        run_id: UUID,
        parent_run_id: UUID | None = None,
        **kwargs: Any,
    ) -> None:
        self._record("tool_error", run_id, {"error": str(error)[:500]})
        self._record_io("tool_error", run_id, {
            "error": str(error),
            "error_type": type(error).__name__,
        }, self._tool_call_index)
        self._tool_call_index += 1
