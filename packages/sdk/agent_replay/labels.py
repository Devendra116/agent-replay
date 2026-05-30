"""Display names for threads (stored in threads.display_name)."""

from __future__ import annotations

import sqlite3


def get_label(conn: sqlite3.Connection, thread_id: str) -> str | None:
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT display_name FROM threads WHERE thread_id = ?",
            (thread_id,),
        )
        row = cur.fetchone()
        return row["display_name"] if row else None
    finally:
        cur.close()


def get_all_labels(conn: sqlite3.Connection) -> dict[str, str]:
    cur = conn.cursor()
    try:
        cur.execute("SELECT thread_id, display_name FROM threads WHERE display_name IS NOT NULL")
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
            "UPDATE threads SET display_name = ? WHERE thread_id = ?",
            (name, thread_id),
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
        cur.execute(
            "UPDATE threads SET display_name = NULL WHERE thread_id = ?",
            (thread_id,),
        )
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        cur.close()
