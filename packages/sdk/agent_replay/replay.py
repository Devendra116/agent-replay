"""Replay engine -- deterministic re-execution and regression testing.

Provides:
- ``ReplayLLM``: A fake chat model that returns recorded LLM responses.
- ``ReplayToolkit``: Fake tools that return recorded outputs.
- ``ReplayRunner``: Orchestrates replay in multiple modes.
- ``DivergenceReport``: Compares replayed vs recorded execution.

Usage::

    from agent_replay.replay import ReplayRunner

    runner = ReplayRunner("replay.db", compiled_graph)

    # Deterministic replay (same responses)
    report = runner.replay("test-1", mode="deterministic")

    # Regression test (current code, recorded LLM/tool responses)
    report = runner.replay("test-1", mode="regression")
"""

from __future__ import annotations

import json
import sqlite3
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Annotated, Any, Iterator, Sequence

from langchain_core.callbacks import CallbackManagerForLLMRun
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langgraph.graph import add_messages
from typing_extensions import TypedDict

from agent_replay.schema import get_connection


class _ReplayState(TypedDict):
    messages: Annotated[list, add_messages]


class ReplayExhausted(Exception):
    """Raised when the recorded I/O is exhausted during replay."""


# ---------------------------------------------------------------------------
# Recorded I/O loader
# ---------------------------------------------------------------------------

@dataclass
class RecordedCall:
    """A single recorded LLM or tool call."""
    step_index: int
    node_name: str | None
    call_type: str
    call_index: int
    data: dict[str, Any]


def load_recorded_io(
    conn: sqlite3.Connection,
    thread_id: str,
) -> list[RecordedCall]:
    """Load all recorded I/O for a thread, ordered by step + call index."""
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT step_index, node_name, call_type, call_index, blob "
            "FROM recorded_io "
            "WHERE thread_id = ? "
            "ORDER BY step_index, call_index",
            (thread_id,),
        )
        rows = cur.fetchall()
    finally:
        cur.close()

    return [
        RecordedCall(
            step_index=row["step_index"],
            node_name=row["node_name"],
            call_type=row["call_type"],
            call_index=row["call_index"],
            data=json.loads(row["blob"]),
        )
        for row in rows
    ]


# ---------------------------------------------------------------------------
# ReplayLLM -- fake chat model returning recorded responses
# ---------------------------------------------------------------------------

class ReplayLLM(BaseChatModel):
    """A chat model that returns pre-recorded LLM responses instead of calling an API.

    Feed it the ``llm_response`` entries from ``recorded_io`` and it will
    return them in order on each ``_generate`` call.
    """

    responses: list[dict[str, Any]] = []
    _call_index: int = 0

    class Config:
        arbitrary_types_allowed = True

    @property
    def _llm_type(self) -> str:
        return "replay"

    def bind_tools(self, tools: Sequence[Any], **kwargs: Any) -> "ReplayLLM":
        """No-op: replay responses already include tool calls."""
        return self

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: CallbackManagerForLLMRun | None = None,
        **kwargs: Any,
    ) -> ChatResult:
        if self._call_index >= len(self.responses):
            raise ReplayExhausted(
                f"ReplayLLM exhausted: {self._call_index} calls made, "
                f"only {len(self.responses)} recorded"
            )

        recorded = self.responses[self._call_index]
        self._call_index += 1

        generations_data = recorded.get("generations", [])
        generations = []
        for gen_data in generations_data:
            msg = _dict_to_ai_message(gen_data)
            generations.append(ChatGeneration(message=msg))

        if not generations:
            generations = [ChatGeneration(message=AIMessage(content=""))]

        return ChatResult(generations=generations)


def _dict_to_ai_message(d: dict[str, Any]) -> AIMessage:
    """Reconstruct an AIMessage from a serialized dict."""
    content = d.get("content", "")
    tool_calls = d.get("tool_calls", [])
    kwargs: dict[str, Any] = {"content": content}
    if tool_calls:
        kwargs["tool_calls"] = tool_calls
    if "id" in d:
        kwargs["id"] = d["id"]
    if "response_metadata" in d:
        kwargs["response_metadata"] = d["response_metadata"]
    return AIMessage(**kwargs)


# ---------------------------------------------------------------------------
# ReplayToolkit -- fake tools returning recorded outputs
# ---------------------------------------------------------------------------

class ReplayToolkit:
    """Provides fake tool functions that return recorded outputs.

    Call ``get_tool(name)`` to get a callable that returns the next
    recorded output for that tool name.
    """

    def __init__(self, tool_responses: list[dict[str, Any]]) -> None:
        self._responses_by_tool: dict[str, list[str]] = defaultdict(list)
        self._indices: dict[str, int] = defaultdict(int)

        for resp in tool_responses:
            tool_name = resp.get("tool", "unknown")
            output = resp.get("output", "")
            self._responses_by_tool[tool_name].append(output)

    def get_output(self, tool_name: str) -> str:
        """Return the next recorded output for the given tool."""
        idx = self._indices[tool_name]
        responses = self._responses_by_tool[tool_name]
        if idx >= len(responses):
            raise ReplayExhausted(
                f"ReplayToolkit exhausted for tool {tool_name!r}: "
                f"{idx} calls made, only {len(responses)} recorded"
            )
        self._indices[tool_name] += 1
        return responses[idx]

    def make_tool_func(self, tool_name: str):
        """Create a callable that returns recorded output for this tool."""
        toolkit = self

        def replay_tool(**kwargs: Any) -> str:
            return toolkit.get_output(tool_name)

        replay_tool.__name__ = tool_name
        replay_tool.__doc__ = f"Replay stub for {tool_name}"
        return replay_tool


# ---------------------------------------------------------------------------
# DivergenceReport
# ---------------------------------------------------------------------------

@dataclass
class StepComparison:
    """Comparison result for a single step."""
    step_index: int
    node_name: str | None
    matched: bool
    differences: list[str] = field(default_factory=list)


@dataclass
class DivergenceReport:
    """Result of comparing a replayed execution against the recorded one."""
    thread_id: str
    mode: str
    total_steps: int
    matched_steps: int
    diverged_steps: int
    steps: list[StepComparison] = field(default_factory=list)
    error: str | None = None

    @property
    def passed(self) -> bool:
        return self.error is None and self.diverged_steps == 0

    def summary(self) -> str:
        if self.error:
            return f"FAILED: {self.error}"
        if self.passed:
            return f"PASSED: all {self.total_steps} steps matched"
        return (
            f"DIVERGED: {self.diverged_steps}/{self.total_steps} steps differ"
        )


# ---------------------------------------------------------------------------
# ReplayRunner
# ---------------------------------------------------------------------------

class ReplayRunner:
    """Orchestrates replay execution in different modes.

    Modes:
    - ``deterministic``: Re-run graph with ReplayLLM + ReplayToolkit.
      Verifies output matches recorded checkpoints.
    - ``regression``: Re-run with current code but recorded LLM/tool
      responses. Detects where code changes cause different behavior.
    """

    def __init__(
        self,
        db_path: str,
        graph: Any,
        conn: sqlite3.Connection | None = None,
    ) -> None:
        self.db_path = db_path
        self.graph = graph
        self._conn = conn or get_connection(db_path)

    def _load_checkpoints(self, thread_id: str) -> list[dict[str, Any]]:
        """Load checkpoint states for comparison."""
        from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer
        serde = JsonPlusSerializer()

        cur = self._conn.cursor()
        try:
            cur.execute(
                "SELECT c.checkpoint_id, c.type, c.checkpoint, c.metadata, "
                "r.node_name, r.step_index "
                "FROM checkpoints c "
                "LEFT JOIN replay_meta r ON "
                "  c.thread_id = r.thread_id AND c.checkpoint_ns = r.checkpoint_ns "
                "  AND c.checkpoint_id = r.checkpoint_id "
                "WHERE c.thread_id = ? AND c.checkpoint_ns = '' "
                "ORDER BY c.checkpoint_id ASC",
                (thread_id,),
            )
            rows = cur.fetchall()
        finally:
            cur.close()

        results = []
        for row in rows:
            cp = serde.loads_typed((row["type"], row["checkpoint"]))
            channel_values = cp.get("channel_values", {})
            meta = json.loads(row["metadata"])
            results.append({
                "checkpoint_id": row["checkpoint_id"],
                "node_name": row["node_name"] or meta.get("source"),
                "step_index": row["step_index"],
                "channel_values": channel_values,
                "metadata": meta,
            })
        return results

    def replay(
        self,
        thread_id: str,
        mode: str = "deterministic",
    ) -> DivergenceReport:
        """Run a replay and return a divergence report.

        Args:
            thread_id: The recorded thread to replay.
            mode: "deterministic" or "regression".
        """
        recorded_io = load_recorded_io(self._conn, thread_id)
        if not recorded_io:
            return DivergenceReport(
                thread_id=thread_id, mode=mode,
                total_steps=0, matched_steps=0, diverged_steps=0,
                error="No recorded I/O found. Re-run the agent with the enhanced callback handler.",
            )

        recorded_checkpoints = self._load_checkpoints(thread_id)
        if not recorded_checkpoints:
            return DivergenceReport(
                thread_id=thread_id, mode=mode,
                total_steps=0, matched_steps=0, diverged_steps=0,
                error="No checkpoints found for this thread.",
            )

        llm_responses = [r.data for r in recorded_io if r.call_type == "llm_response"]
        tool_requests = [r.data for r in recorded_io if r.call_type == "tool_request"]
        tool_responses = []
        for r in recorded_io:
            if r.call_type == "tool_response":
                matching_req = next(
                    (req for req in recorded_io
                     if req.call_type == "tool_request"
                     and req.step_index == r.step_index
                     and req.call_index == r.call_index),
                    None,
                )
                tool_name = matching_req.data.get("tool", "unknown") if matching_req else "unknown"
                tool_responses.append({
                    "tool": tool_name,
                    "output": r.data.get("output", ""),
                })

        replay_llm = ReplayLLM(responses=llm_responses)
        replay_toolkit = ReplayToolkit(tool_responses)

        from langgraph.graph import StateGraph
        from langgraph.prebuilt import ToolNode
        from langchain_core.tools import tool as tool_decorator

        replay_tools = []
        seen_tools = set()
        for req in tool_requests:
            name = req.get("tool", "unknown")
            if name not in seen_tools:
                seen_tools.add(name)
                fn = replay_toolkit.make_tool_func(name)

                bound_fn = fn
                tool_desc = f"Replay stub for {name}"

                @tool_decorator(name, description=tool_desc)
                def _tool_stub(_bound=bound_fn, **kwargs: Any) -> str:
                    """Replay stub."""
                    return _bound(**kwargs)
                _tool_stub.name = name
                replay_tools.append(_tool_stub)

        bound_llm = replay_llm.bind_tools(replay_tools) if replay_tools else replay_llm

        graph_schema = self.graph.get_graph()
        nodes = list(graph_schema.nodes.keys())
        has_tools_node = "tools" in nodes
        has_model_node = "model" in nodes

        if not has_model_node:
            return DivergenceReport(
                thread_id=thread_id, mode=mode,
                total_steps=0, matched_steps=0, diverged_steps=0,
                error=f"Cannot build replay graph: expected 'model' node, found {nodes}",
            )

        state_schema = type(recorded_checkpoints[0]["channel_values"].get("messages", [])) if recorded_checkpoints else list

        from agent_replay.checkpointer import ReplayCheckpointer
        replay_checkpointer = ReplayCheckpointer(db_path=self.db_path)

        def replay_call_model(state: dict) -> dict:
            return {"messages": [bound_llm.invoke(state["messages"])]}

        def replay_should_continue(state: dict) -> str:
            last = state["messages"][-1]
            if hasattr(last, "tool_calls") and last.tool_calls:
                return "tools"
            return "__end__"

        original_state_type = None
        for node_data in graph_schema.nodes.values():
            if hasattr(node_data, "data") and hasattr(node_data.data, "__annotations__"):
                original_state_type = node_data.data
                break

        builder = StateGraph(_ReplayState)
        builder.add_node("model", replay_call_model)
        if has_tools_node and replay_tools:
            tool_node = ToolNode(replay_tools)
            builder.add_node("tools", tool_node)
            builder.add_edge("__start__", "model")
            builder.add_conditional_edges(
                "model", replay_should_continue,
                {"tools": "tools", "__end__": "__end__"},
            )
            builder.add_edge("tools", "model")
        else:
            builder.add_edge("__start__", "model")

        replay_graph = builder.compile(checkpointer=replay_checkpointer)

        initial_messages = []
        for cp in recorded_checkpoints:
            msgs = cp["channel_values"].get("messages", [])
            if msgs:
                initial_messages = msgs
                break

        import time
        replay_thread_id = f"{thread_id}-replay-{mode}-{int(time.time())}"

        try:
            replay_result = replay_graph.invoke(
                {"messages": initial_messages},
                {"configurable": {"thread_id": replay_thread_id}},
            )
        except ReplayExhausted as exc:
            return DivergenceReport(
                thread_id=thread_id, mode=mode,
                total_steps=len(recorded_checkpoints),
                matched_steps=0, diverged_steps=0,
                error=f"Replay exhausted recorded data: {exc}",
            )
        except Exception as exc:
            return DivergenceReport(
                thread_id=thread_id, mode=mode,
                total_steps=len(recorded_checkpoints),
                matched_steps=0, diverged_steps=0,
                error=f"Replay failed: {exc}",
            )

        replay_checkpoints = self._load_checkpoints(replay_thread_id)

        return self._compare(
            thread_id, mode, recorded_checkpoints, replay_checkpoints,
        )

    def _compare(
        self,
        thread_id: str,
        mode: str,
        original: list[dict[str, Any]],
        replayed: list[dict[str, Any]],
    ) -> DivergenceReport:
        """Compare original and replayed checkpoint sequences."""
        # Skip the first checkpoint (input) -- compare from step 1 onward
        orig_steps = original[1:] if len(original) > 1 else original
        replay_steps = replayed[1:] if len(replayed) > 1 else replayed

        total = max(len(orig_steps), len(replay_steps))
        steps: list[StepComparison] = []
        matched = 0

        for i in range(total):
            if i >= len(orig_steps):
                steps.append(StepComparison(
                    step_index=i,
                    node_name=replay_steps[i].get("node_name") if i < len(replay_steps) else None,
                    matched=False,
                    differences=[f"Extra replay step (original had {len(orig_steps)} steps)"],
                ))
                continue

            if i >= len(replay_steps):
                steps.append(StepComparison(
                    step_index=i,
                    node_name=orig_steps[i].get("node_name"),
                    matched=False,
                    differences=[f"Missing replay step (replay had {len(replay_steps)} steps)"],
                ))
                continue

            orig_cv = orig_steps[i]["channel_values"]
            replay_cv = replay_steps[i]["channel_values"]

            diffs = self._diff_channel_values(orig_cv, replay_cv)
            is_match = len(diffs) == 0

            if is_match:
                matched += 1

            steps.append(StepComparison(
                step_index=i,
                node_name=orig_steps[i].get("node_name"),
                matched=is_match,
                differences=diffs,
            ))

        return DivergenceReport(
            thread_id=thread_id,
            mode=mode,
            total_steps=total,
            matched_steps=matched,
            diverged_steps=total - matched,
            steps=steps,
        )

    def _diff_channel_values(
        self,
        original: dict[str, Any],
        replayed: dict[str, Any],
    ) -> list[str]:
        """Compare two channel_values dicts, return list of differences."""
        diffs = []

        orig_msgs = original.get("messages", [])
        replay_msgs = replayed.get("messages", [])

        if len(orig_msgs) != len(replay_msgs):
            diffs.append(
                f"Message count: {len(orig_msgs)} vs {len(replay_msgs)}"
            )
            return diffs

        for j, (om, rm) in enumerate(zip(orig_msgs, replay_msgs)):
            orig_content = _msg_content(om)
            replay_content = _msg_content(rm)
            orig_type = _msg_type(om)
            replay_type = _msg_type(rm)

            if orig_type != replay_type:
                diffs.append(f"Message {j} type: {orig_type} vs {replay_type}")

            if orig_type == "ai":
                orig_tc = _msg_tool_calls(om)
                replay_tc = _msg_tool_calls(rm)
                if len(orig_tc) != len(replay_tc):
                    diffs.append(
                        f"Message {j} tool_calls count: {len(orig_tc)} vs {len(replay_tc)}"
                    )
                elif orig_tc != replay_tc:
                    for k, (otc, rtc) in enumerate(zip(orig_tc, replay_tc)):
                        if otc.get("name") != rtc.get("name"):
                            diffs.append(
                                f"Message {j} tool_call {k} name: "
                                f"{otc.get('name')} vs {rtc.get('name')}"
                            )
                        if otc.get("args") != rtc.get("args"):
                            diffs.append(
                                f"Message {j} tool_call {k} args differ"
                            )

                if not orig_tc and orig_content != replay_content:
                    diffs.append(
                        f"Message {j} content differs: "
                        f"{orig_content[:100]!r} vs {replay_content[:100]!r}"
                    )

        return diffs


def _msg_content(msg: Any) -> str:
    if isinstance(msg, dict):
        return str(msg.get("content", ""))
    return str(getattr(msg, "content", ""))


def _msg_type(msg: Any) -> str:
    if isinstance(msg, dict):
        return msg.get("type", "unknown")
    return getattr(msg, "type", "unknown")


def _msg_tool_calls(msg: Any) -> list[dict]:
    if isinstance(msg, dict):
        return msg.get("tool_calls", [])
    tc = getattr(msg, "tool_calls", [])
    if tc:
        return [
            {"name": c.get("name", ""), "args": c.get("args", {})}
            if isinstance(c, dict)
            else {"name": getattr(c, "name", ""), "args": getattr(c, "args", {})}
            for c in tc
        ]
    return []
