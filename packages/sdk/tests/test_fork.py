"""ForkManager tests."""

from __future__ import annotations

import pytest

from langgraph_replay.fork import ForkManager

from conftest import seed_checkpoint


def test_fork_creates_branch_thread(conn):
    seed_checkpoint(conn, thread_id="run-1", checkpoint_id="cp-1", step=3)

    mgr = ForkManager("unused", conn=conn)
    config = mgr.fork("run-1", "cp-1", new_thread_id="branch-1")

    new_thread = config["configurable"]["thread_id"]
    new_cp = config["configurable"]["checkpoint_id"]
    assert new_thread == "branch-1"
    assert new_cp != "cp-1"

    row = conn.execute(
        "SELECT thread_type, parent_id, source_checkpoint_id FROM threads WHERE thread_id = ?",
        (new_thread,),
    ).fetchone()
    assert row["thread_type"] == "branch"
    assert row["parent_id"] == "run-1"
    assert row["source_checkpoint_id"] == "cp-1"

    branches = mgr.list_branches("run-1")
    assert len(branches) == 1
    assert branches[0]["thread_id"] == "branch-1"


def test_fork_missing_checkpoint_raises(conn):
    mgr = ForkManager("unused", conn=conn)
    with pytest.raises(ValueError, match="Checkpoint not found"):
        mgr.fork("missing", "cp-1")
