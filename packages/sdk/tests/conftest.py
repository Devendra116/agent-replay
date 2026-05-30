"""Shared pytest fixtures."""

from __future__ import annotations

import json
from datetime import datetime, timezone

import pytest

from langgraph_replay.schema import get_connection


@pytest.fixture
def db_path(tmp_path):
    return str(tmp_path / "test.db")


@pytest.fixture
def conn(db_path):
    connection = get_connection(db_path)
    yield connection
    connection.close()


def seed_checkpoint(
    conn,
    *,
    thread_id: str = "run-1",
    checkpoint_id: str = "cp-1",
    checkpoint_ns: str = "",
    step: int = 2,
    parent_id: str | None = None,
) -> None:
    """Insert minimal thread + checkpoint rows for fork/restart tests."""
    now = datetime.now(timezone.utc).isoformat()
    meta = json.dumps({"step": step, "source": "loop"}).encode("utf-8")
    cp_blob = b'{"v":1,"ts":"2024-01-01T00:00:00","id":"cp-1","channel_values":{}}'

    conn.execute(
        "INSERT INTO threads (thread_id, parent_id, thread_type, created_at) "
        "VALUES (?, ?, 'workflow', ?)",
        (thread_id, parent_id, now),
    )
    conn.execute(
        "INSERT INTO checkpoints "
        "(thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id, "
        "type, checkpoint, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (thread_id, checkpoint_ns, checkpoint_id, None, "checkpoint", cp_blob, meta),
    )
    conn.execute(
        "INSERT INTO replay_meta "
        "(thread_id, checkpoint_ns, checkpoint_id, wall_clock_ms, node_name, step_index) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (thread_id, checkpoint_ns, checkpoint_id, 1000.0, "agent", step),
    )
    conn.commit()
