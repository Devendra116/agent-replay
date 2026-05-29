"""Display names for threads (user-defined labels)."""

from __future__ import annotations

import sqlite3


def get_label(conn: sqlite3.Connection, thread_id: str) -> str | None:
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT display_name FROM thread_labels WHERE thread_id = ?",
            (thread_id,),
        )
        row = cur.fetchone()
        return row["display_name"] if row else None
    finally:
        cur.close()


def get_all_labels(conn: sqlite3.Connection) -> dict[str, str]:
    cur = conn.cursor()
    try:
        cur.execute("SELECT thread_id, display_name FROM thread_labels")
        return {row["thread_id"]: row["display_name"] for row in cur.fetchall()}
    finally:
        cur.close()


def set_label(conn: sqlite3.Connection, thread_id: str, display_name: str) -> None:
    name = display_name.strip()
    if not name:
        raise ValueError("display_name cannot be empty")
    cur = conn.cursor()
    try:
        cur.execute(
            "INSERT INTO thread_labels (thread_id, display_name) VALUES (?, ?) "
            "ON CONFLICT(thread_id) DO UPDATE SET display_name = excluded.display_name",
            (thread_id, name),
        )
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        cur.close()


def delete_label(conn: sqlite3.Connection, thread_id: str) -> None:
    cur = conn.cursor()
    try:
        cur.execute("DELETE FROM thread_labels WHERE thread_id = ?", (thread_id,))
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        cur.close()
