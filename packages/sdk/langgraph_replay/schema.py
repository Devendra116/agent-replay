"""SQLite schema creation for langgraph-replay."""

from __future__ import annotations

import sqlite3
from pathlib import Path

SCHEMA_VERSION = 2

_DDL = """\
PRAGMA journal_mode=WAL;

CREATE TABLE IF NOT EXISTS threads (
    thread_id               TEXT PRIMARY KEY,
    parent_id               TEXT,
    thread_type             TEXT NOT NULL DEFAULT 'workflow',
    source_checkpoint_id    TEXT,
    display_name            TEXT,
    created_at              TEXT NOT NULL,
    FOREIGN KEY (parent_id) REFERENCES threads(thread_id)
);

CREATE TABLE IF NOT EXISTS checkpoints (
    thread_id       TEXT    NOT NULL,
    checkpoint_ns   TEXT    NOT NULL DEFAULT '',
    checkpoint_id   TEXT    NOT NULL,
    parent_checkpoint_id TEXT,
    type            TEXT    NOT NULL,
    checkpoint      BLOB   NOT NULL,
    metadata        BLOB   NOT NULL,
    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id)
);

CREATE TABLE IF NOT EXISTS writes (
    thread_id       TEXT    NOT NULL,
    checkpoint_ns   TEXT    NOT NULL DEFAULT '',
    checkpoint_id   TEXT    NOT NULL,
    task_id         TEXT    NOT NULL,
    idx             INTEGER NOT NULL,
    channel         TEXT    NOT NULL,
    type            TEXT,
    value           BLOB,
    task_path       TEXT    NOT NULL DEFAULT '',
    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id, task_id, idx)
);

CREATE TABLE IF NOT EXISTS replay_meta (
    thread_id       TEXT    NOT NULL,
    checkpoint_ns   TEXT    NOT NULL DEFAULT '',
    checkpoint_id   TEXT    NOT NULL,
    wall_clock_ms   REAL,
    node_name       TEXT,
    step_index      INTEGER,
    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id),
    FOREIGN KEY (thread_id, checkpoint_ns, checkpoint_id)
        REFERENCES checkpoints(thread_id, checkpoint_ns, checkpoint_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS executions (
    execution_id        TEXT PRIMARY KEY,
    thread_id           TEXT NOT NULL UNIQUE,
    status              TEXT NOT NULL DEFAULT 'pending',
    input_summary       TEXT,
    error_message       TEXT,
    checkpoints_before  INTEGER,
    checkpoints_after   INTEGER,
    restart_from_step   INTEGER,
    source_thread_id    TEXT,
    started_at          TEXT,
    completed_at        TEXT,
    FOREIGN KEY (thread_id) REFERENCES threads(thread_id)
);

CREATE TABLE IF NOT EXISTS events (
    id              TEXT    PRIMARY KEY,
    thread_id       TEXT    NOT NULL,
    checkpoint_id   TEXT,
    event_type      TEXT    NOT NULL,
    data            BLOB,
    timestamp       TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS recorded_io (
    id              TEXT    PRIMARY KEY,
    thread_id       TEXT    NOT NULL,
    step_index      INTEGER NOT NULL,
    node_name       TEXT,
    call_type       TEXT    NOT NULL,
    call_index      INTEGER NOT NULL DEFAULT 0,
    type            TEXT,
    blob            BLOB    NOT NULL,
    timestamp       TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recorded_io_thread
    ON recorded_io(thread_id, step_index, node_name, call_type, call_index);

CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER NOT NULL
);
"""

_MIGRATION_V2 = """\
ALTER TABLE executions ADD COLUMN restart_from_step INTEGER;
ALTER TABLE executions ADD COLUMN source_thread_id TEXT;

CREATE TABLE IF NOT EXISTS recorded_io (
    id              TEXT    PRIMARY KEY,
    thread_id       TEXT    NOT NULL,
    step_index      INTEGER NOT NULL,
    node_name       TEXT,
    call_type       TEXT    NOT NULL,
    call_index      INTEGER NOT NULL DEFAULT 0,
    type            TEXT,
    blob            BLOB    NOT NULL,
    timestamp       TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recorded_io_thread
    ON recorded_io(thread_id, step_index, node_name, call_type, call_index);
"""


def get_connection(db_path: str | Path) -> sqlite3.Connection:
    """Open (or create) the replay database and ensure the schema exists."""
    db_path = str(db_path)
    conn = sqlite3.Connection(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    _ensure_schema(conn)
    return conn


def _ensure_schema(conn: sqlite3.Connection) -> None:
    """Create tables if they don't exist, and run migrations for older schemas."""
    cur = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_version'"
    )
    if cur.fetchone() is None:
        conn.executescript(_DDL)
        conn.execute("INSERT INTO schema_version (version) VALUES (?)", (SCHEMA_VERSION,))
        conn.commit()
        return

    row = conn.execute("SELECT version FROM schema_version LIMIT 1").fetchone()
    current = row["version"] if row else 0
    if current >= SCHEMA_VERSION:
        return

    if current < 2:
        for stmt in _MIGRATION_V2.strip().split(";"):
            stmt = stmt.strip()
            if stmt:
                try:
                    conn.execute(stmt)
                except sqlite3.OperationalError:
                    pass  # column/table already exists
        conn.commit()

    conn.execute("UPDATE schema_version SET version = ?", (SCHEMA_VERSION,))
    conn.commit()
