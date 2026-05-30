"""StateDiffEngine tests."""

from __future__ import annotations

from langgraph_replay.diff import StateDiffEngine


class _Msg:
    """Minimal LangChain-style message stand-in."""

    def __init__(self, type_: str, content: str) -> None:
        self.type = type_
        self.content = content


def test_unchanged_keys():
    diff = StateDiffEngine.diff({"a": 1, "b": "x"}, {"a": 1, "b": "x"})
    assert diff["added"] == {}
    assert diff["removed"] == {}
    assert diff["changed"] == {}
    assert set(diff["unchanged"]) == {"a", "b"}


def test_added_and_removed_keys():
    diff = StateDiffEngine.diff({"a": 1}, {"b": 2})
    assert diff["added"] == {"b": 2}
    assert diff["removed"] == {"a": 1}
    assert diff["changed"] == {}


def test_scalar_change():
    diff = StateDiffEngine.diff({"count": 1}, {"count": 2})
    assert diff["changed"]["count"] == {"old": 1, "new": 2}


def test_messages_appended():
    old = [_Msg("human", "hi")]
    new = old + [_Msg("ai", "hello")]
    diff = StateDiffEngine.diff({"messages": old}, {"messages": new})

    msg_diff = diff["changed"]["messages"]
    assert msg_diff["type"] == "messages_appended"
    assert msg_diff["count"] == 1
    assert msg_diff["added"][0]["type"] == "ai"


def test_messages_changed_when_edited():
    old = [_Msg("human", "hi")]
    new = [_Msg("human", "hey")]
    diff = StateDiffEngine.diff({"messages": old}, {"messages": new})

    msg_diff = diff["changed"]["messages"]
    assert msg_diff["type"] == "messages_changed"
    assert msg_diff["old_count"] == 1
    assert msg_diff["new_count"] == 1
