"""StateDiffEngine – structured state comparison between checkpoints.

Produces JSON-serializable diffs that the dashboard can render, with
special handling for LangChain message lists (appended via add_messages
reducer).
"""

from __future__ import annotations

from typing import Any

from deepdiff import DeepDiff


def _is_message_like(obj: Any) -> bool:
    """Heuristic: does *obj* look like a LangChain BaseMessage?"""
    return hasattr(obj, "content") and hasattr(obj, "type")


def _message_summary(msg: Any) -> dict[str, Any]:
    """Produce a small JSON-friendly summary of a message object."""
    if isinstance(msg, dict):
        return {
            "type": msg.get("type", "unknown"),
            "content": str(msg.get("content", ""))[:200],
        }
    if _is_message_like(msg):
        return {
            "type": getattr(msg, "type", "unknown"),
            "content": str(getattr(msg, "content", ""))[:200],
        }
    return {"type": "unknown", "content": str(msg)[:200]}


def _full_message(msg: Any) -> dict[str, Any]:
    """Produce a complete JSON-friendly representation of a message."""
    if isinstance(msg, dict):
        result: dict[str, Any] = {
            "type": msg.get("type", "unknown"),
            "content": str(msg.get("content", "")),
        }
        if msg.get("tool_calls"):
            result["tool_calls"] = msg["tool_calls"]
        if msg.get("name"):
            result["name"] = msg["name"]
        if msg.get("tool_call_id"):
            result["tool_call_id"] = msg["tool_call_id"]
        return result
    if _is_message_like(msg):
        result = {
            "type": getattr(msg, "type", "unknown"),
            "content": str(getattr(msg, "content", "")),
        }
        if hasattr(msg, "tool_calls") and msg.tool_calls:
            result["tool_calls"] = [
                {"name": tc.get("name", ""), "args": tc.get("args", {})}
                if isinstance(tc, dict) else
                {"name": getattr(tc, "name", ""), "args": getattr(tc, "args", {})}
                for tc in msg.tool_calls
            ]
        if hasattr(msg, "name") and msg.name:
            result["name"] = msg.name
        if hasattr(msg, "tool_call_id") and msg.tool_call_id:
            result["tool_call_id"] = msg.tool_call_id
        return result
    return {"type": "unknown", "content": str(msg)[:500]}


def _diff_message_lists(
    old: list[Any], new: list[Any]
) -> dict[str, Any]:
    """Full diff for message channels.

    Returns all messages from both old and new with their full content,
    marking which were added, removed, or changed.
    """
    old_full = [_full_message(m) for m in old]
    new_full = [_full_message(m) for m in new]

    if len(new) >= len(old) and new[: len(old)] == old:
        added = [_full_message(m) for m in new[len(old):]]
        return {
            "type": "messages_appended",
            "added": added,
            "count": len(added),
            "existing_count": len(old),
            "old_messages": old_full,
            "new_messages": new_full,
        }

    return {
        "type": "messages_changed",
        "old_count": len(old),
        "new_count": len(new),
        "old_messages": old_full,
        "new_messages": new_full,
    }


class StateDiffEngine:
    """Computes structured diffs between two checkpoint state dicts."""

    @staticmethod
    def diff(
        state_a: dict[str, Any],
        state_b: dict[str, Any],
    ) -> dict[str, Any]:
        """Return a JSON-serializable diff between *state_a* and *state_b*.

        Returns a dict with keys:
          added     – keys present in B but not A
          removed   – keys present in A but not B
          changed   – keys present in both but with different values
          unchanged – keys present in both with identical values
        """
        keys_a = set(state_a.keys())
        keys_b = set(state_b.keys())

        added: dict[str, Any] = {}
        removed: dict[str, Any] = {}
        changed: dict[str, Any] = {}
        unchanged: list[str] = []

        for k in keys_b - keys_a:
            added[k] = _safe_serialize(state_b[k])

        for k in keys_a - keys_b:
            removed[k] = _safe_serialize(state_a[k])

        for k in keys_a & keys_b:
            va, vb = state_a[k], state_b[k]
            if va == vb:
                unchanged.append(k)
                continue

            if (
                isinstance(va, list)
                and isinstance(vb, list)
                and va
                and _is_message_like(va[0])
            ):
                changed[k] = _diff_message_lists(va, vb)
            else:
                changed[k] = {
                    "old": _safe_serialize(va),
                    "new": _safe_serialize(vb),
                }

        return {
            "added": added,
            "removed": removed,
            "changed": changed,
            "unchanged": unchanged,
        }


def _safe_serialize(obj: Any) -> Any:
    """Best-effort JSON-safe representation of *obj*."""
    if obj is None or isinstance(obj, (bool, int, float, str)):
        return obj
    if isinstance(obj, dict):
        return {str(k): _safe_serialize(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_safe_serialize(v) for v in obj]
    if _is_message_like(obj):
        return _message_summary(obj)
    try:
        return str(obj)
    except Exception:
        return "<unserializable>"
