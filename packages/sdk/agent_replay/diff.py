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


def _diff_message_lists(
    old: list[Any], new: list[Any]
) -> dict[str, Any]:
    """Optimised diff for append-only message channels.

    Since `add_messages` is an append reducer the common case is that *new*
    is *old* with extra messages tacked on.  We detect that fast-path and
    fall back to a generic list diff otherwise.
    """
    if len(new) >= len(old) and new[: len(old)] == old:
        added = [_message_summary(m) for m in new[len(old):]]
        return {"type": "messages_appended", "added": added, "count": len(added)}

    return {
        "type": "messages_changed",
        "old_count": len(old),
        "new_count": len(new),
        "diff": str(DeepDiff(old, new, verbose_level=1)),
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
