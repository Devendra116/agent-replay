"""Schema initialization tests."""

from __future__ import annotations

from langgraph_replay.schema import SCHEMA_VERSION, get_connection


def test_creates_schema_on_first_open(db_path):
    conn = get_connection(db_path)
    try:
        tables = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
        assert "threads" in tables
        assert "checkpoints" in tables
        assert "recorded_io" in tables

        version = conn.execute("SELECT version FROM schema_version").fetchone()[0]
        assert version == SCHEMA_VERSION
    finally:
        conn.close()


def test_reopen_existing_db(db_path):
    conn1 = get_connection(db_path)
    conn1.close()
    conn2 = get_connection(db_path)
    try:
        version = conn2.execute("SELECT version FROM schema_version").fetchone()[0]
        assert version == SCHEMA_VERSION
    finally:
        conn2.close()
