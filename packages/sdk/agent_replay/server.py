"""FastAPI server for the agent-replay dashboard.

Serves two things:
  1. REST API that the React dashboard consumes (``/api/...``)
  2. The pre-built dashboard static files (``/`` catch-all)

When an optional *graph* is supplied to :func:`create_app` or
:func:`serve`, a ``POST /api/threads/{thread_id}/run`` endpoint is
enabled that resumes execution from the thread's latest checkpoint.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer
from langgraph.graph.state import CompiledStateGraph
from pydantic import BaseModel

from agent_replay.diff import StateDiffEngine
from agent_replay.fork import ForkManager
from agent_replay.labels import get_all_labels, get_label, set_label
from agent_replay.schema import get_connection

_STATIC_DIR = Path(__file__).parent / "static"
_serde = JsonPlusSerializer()


class ForkRequest(BaseModel):
    checkpoint_id: str
    new_thread_id: str | None = None
    display_name: str | None = None
    instruction: str | None = None
    run: bool = False


class RunRequest(BaseModel):
    input: dict[str, Any] | None = None
    instruction: str | None = None


class LabelRequest(BaseModel):
    display_name: str


def _safe_json(obj: Any) -> Any:
    """Best-effort conversion to JSON-serializable form."""
    if obj is None or isinstance(obj, (bool, int, float, str)):
        return obj
    if isinstance(obj, bytes):
        return f"<bytes len={len(obj)}>"
    if isinstance(obj, dict):
        return {str(k): _safe_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_safe_json(v) for v in obj]
    if hasattr(obj, "dict"):
        try:
            return _safe_json(obj.dict())
        except Exception:
            pass
    if hasattr(obj, "content") and hasattr(obj, "type"):
        return {
            "type": getattr(obj, "type", "unknown"),
            "content": str(getattr(obj, "content", ""))[:500],
            "id": getattr(obj, "id", None),
        }
    try:
        return str(obj)
    except Exception:
        return "<unserializable>"


def create_app(
    db_path: str = "replay.db",
    graph: CompiledStateGraph | None = None,
) -> FastAPI:
    """Build and return the FastAPI application.

    Parameters
    ----------
    db_path:
        Path to the SQLite database file.
    graph:
        Optional compiled LangGraph graph.  When provided, the server
        exposes ``POST /api/threads/{thread_id}/run`` which resumes
        execution from a thread's latest checkpoint — making forks
        runnable directly from the dashboard.
    """
    app = FastAPI(title="agent-replay", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    conn = get_connection(db_path)
    fork_mgr = ForkManager(db_path, conn=conn)
    _graph = graph

    def _checkpoint_count(thread_id: str) -> int:
        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT COUNT(*) as cnt FROM checkpoints WHERE thread_id = ?",
                (thread_id,),
            )
            return int(cur.fetchone()["cnt"])
        finally:
            cur.close()

    def _resolve_run_input(req: RunRequest | None) -> dict[str, Any] | None:
        if req is None:
            return None
        if req.instruction and req.instruction.strip():
            return {"messages": [("user", req.instruction.strip())]}
        return req.input

    def _thread_row(tid: str, labels: dict[str, str], fork_targets: set[str]) -> dict[str, Any]:
        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT COUNT(*) as cnt FROM checkpoints WHERE thread_id = ?",
                (tid,),
            )
            cnt = cur.fetchone()["cnt"]
            cur.execute(
                "SELECT checkpoint_id FROM checkpoints "
                "WHERE thread_id = ? ORDER BY checkpoint_id DESC LIMIT 1",
                (tid,),
            )
            latest = cur.fetchone()
            cur.execute(
                "SELECT metadata FROM checkpoints "
                "WHERE thread_id = ? ORDER BY checkpoint_id DESC LIMIT 1",
                (tid,),
            )
            meta_row = cur.fetchone()
            meta = json.loads(meta_row["metadata"]) if meta_row else {}
        finally:
            cur.close()

        return {
            "thread_id": tid,
            "display_name": labels.get(tid),
            "is_fork": tid in fork_targets,
            "checkpoint_count": cnt,
            "latest_checkpoint_id": latest["checkpoint_id"] if latest else None,
            "latest_step": meta.get("step"),
            "latest_source": meta.get("source"),
        }

    # ------------------------------------------------------------------ #
    # API routes
    # ------------------------------------------------------------------ #

    @app.get("/api/capabilities")
    def capabilities():
        return {"run_enabled": _graph is not None}

    @app.get("/api/threads")
    def list_threads():
        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT DISTINCT thread_id FROM checkpoints ORDER BY thread_id"
            )
            threads = [row["thread_id"] for row in cur.fetchall()]
        finally:
            cur.close()

        labels = get_all_labels(conn)
        fork_targets = fork_mgr.get_fork_targets()
        return [_thread_row(tid, labels, fork_targets) for tid in threads]

    @app.get("/api/forks")
    def list_all_forks():
        labels = get_all_labels(conn)
        forks = fork_mgr.list_all_forks()
        enriched = []
        for f in forks:
            enriched.append({
                **f,
                "source_display_name": labels.get(f["source_thread_id"]),
                "target_display_name": labels.get(f["target_thread_id"]),
            })
        return enriched

    @app.patch("/api/threads/{thread_id}/label")
    def rename_thread(thread_id: str, req: LabelRequest):
        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT 1 FROM checkpoints WHERE thread_id = ? LIMIT 1",
                (thread_id,),
            )
            if cur.fetchone() is None:
                raise HTTPException(404, f"Thread {thread_id} not found")
        finally:
            cur.close()
        try:
            set_label(conn, thread_id, req.display_name)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        return {"thread_id": thread_id, "display_name": req.display_name.strip()}

    @app.get("/api/threads/{thread_id}/steps")
    def list_steps(thread_id: str):
        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT c.checkpoint_id, c.parent_checkpoint_id, c.metadata, "
                "r.wall_clock_ms, r.node_name, r.step_index "
                "FROM checkpoints c "
                "LEFT JOIN replay_meta r ON "
                "  c.thread_id = r.thread_id AND c.checkpoint_ns = r.checkpoint_ns "
                "  AND c.checkpoint_id = r.checkpoint_id "
                "WHERE c.thread_id = ? "
                "ORDER BY c.checkpoint_id ASC",
                (thread_id,),
            )
            rows = cur.fetchall()
        finally:
            cur.close()

        steps = []
        for row in rows:
            meta = json.loads(row["metadata"])
            steps.append({
                "checkpoint_id": row["checkpoint_id"],
                "parent_checkpoint_id": row["parent_checkpoint_id"],
                "step": meta.get("step"),
                "source": meta.get("source"),
                "wall_clock_ms": row["wall_clock_ms"],
                "node_name": row["node_name"],
                "step_index": row["step_index"],
            })
        return steps

    @app.get("/api/threads/{thread_id}/steps/{checkpoint_id}/state")
    def get_step_state(thread_id: str, checkpoint_id: str):
        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT type, checkpoint, metadata FROM checkpoints "
                "WHERE thread_id = ? AND checkpoint_id = ?",
                (thread_id, checkpoint_id),
            )
            row = cur.fetchone()
        finally:
            cur.close()

        if row is None:
            raise HTTPException(404, "Checkpoint not found")

        checkpoint = _serde.loads_typed((row["type"], row["checkpoint"]))
        channel_values = checkpoint.get("channel_values", {})
        meta = json.loads(row["metadata"])

        return {
            "checkpoint_id": checkpoint_id,
            "channel_values": _safe_json(channel_values),
            "metadata": meta,
        }

    @app.get("/api/threads/{thread_id}/diff/{checkpoint_a}/{checkpoint_b}")
    def get_diff(thread_id: str, checkpoint_a: str, checkpoint_b: str):
        def _load_values(cid: str) -> dict[str, Any]:
            cur = conn.cursor()
            try:
                cur.execute(
                    "SELECT type, checkpoint FROM checkpoints "
                    "WHERE thread_id = ? AND checkpoint_id = ?",
                    (thread_id, cid),
                )
                row = cur.fetchone()
            finally:
                cur.close()
            if row is None:
                raise HTTPException(404, f"Checkpoint {cid} not found")
            cp = _serde.loads_typed((row["type"], row["checkpoint"]))
            return _safe_json(cp.get("channel_values", {}))

        state_a = _load_values(checkpoint_a)
        state_b = _load_values(checkpoint_b)
        return StateDiffEngine.diff(state_a, state_b)

    @app.post("/api/threads/{thread_id}/fork")
    def create_fork(thread_id: str, req: ForkRequest):
        try:
            config = fork_mgr.fork(
                source_thread=thread_id,
                checkpoint_id=req.checkpoint_id,
                new_thread_id=req.new_thread_id,
            )
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

        new_tid = config["configurable"]["thread_id"]
        if req.display_name:
            set_label(conn, new_tid, req.display_name)

        payload: dict[str, Any] = {
            "config": config,
            "thread_id": new_tid,
            "display_name": get_label(conn, new_tid),
        }

        if req.run:
            if _graph is None:
                raise HTTPException(
                    501,
                    "Run after fork requires a graph. "
                    "Use agent-replay dev --graph module:factory.",
                )
            input_data = None
            if req.instruction and req.instruction.strip():
                input_data = {"messages": [("user", req.instruction.strip())]}
            count_before = _checkpoint_count(new_tid)
            try:
                result = _graph.invoke(input_data, config)
            except Exception as exc:
                raise HTTPException(
                    500, f"Graph execution failed: {exc}"
                ) from exc
            count_after = _checkpoint_count(new_tid)
            if count_after <= count_before and not input_data:
                payload["run"] = {
                    "status": "no_op",
                    "checkpoints_before": count_before,
                    "checkpoints_after": count_after,
                    "message": (
                        "Agent was already finished at this step. "
                        "Fork again from an earlier step, or use an instruction."
                    ),
                }
            else:
                payload["run"] = {
                    "status": "completed",
                    "checkpoints_before": count_before,
                    "checkpoints_after": count_after,
                    "result": _safe_json(result),
                }

        return payload

    @app.get("/api/threads/{thread_id}/forks")
    def list_forks(thread_id: str):
        return fork_mgr.list_forks(thread_id)

    @app.post("/api/threads/{thread_id}/run")
    def run_thread(thread_id: str, req: RunRequest | None = None):
        """Run the graph by forking the thread first, keeping the original immutable.

        Creates a new "run" branch from the latest checkpoint, executes
        the graph on it, and returns the new thread.  The source thread
        is never modified.
        """
        if _graph is None:
            raise HTTPException(
                501,
                "Run is not available — the server was started without a graph. "
                "Pass your compiled graph to serve(graph=...) or use "
                "agent-replay dev --graph module:factory.",
            )

        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT checkpoint_id, checkpoint_ns FROM checkpoints "
                "WHERE thread_id = ? ORDER BY checkpoint_id DESC LIMIT 1",
                (thread_id,),
            )
            row = cur.fetchone()
        finally:
            cur.close()

        if row is None:
            raise HTTPException(404, f"No checkpoints found for thread {thread_id}")

        checkpoint_id = row["checkpoint_id"]

        # Fork from the latest checkpoint → new thread
        try:
            fork_config = fork_mgr.fork(
                source_thread=thread_id,
                checkpoint_id=checkpoint_id,
            )
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

        new_tid = fork_config["configurable"]["thread_id"]

        # Label the run branch
        source_label = get_label(conn, thread_id) or thread_id[:10]
        run_label = f"Run · {source_label}"
        if req and req.instruction and req.instruction.strip():
            run_label = f"Run · {req.instruction.strip()[:40]}"
        set_label(conn, new_tid, run_label)

        input_data = _resolve_run_input(req)
        count_before = _checkpoint_count(new_tid)
        try:
            result = _graph.invoke(input_data, fork_config)
        except Exception as exc:
            raise HTTPException(
                500, f"Graph execution failed: {exc}"
            ) from exc
        count_after = _checkpoint_count(new_tid)

        if count_after <= count_before and not input_data:
            return {
                "thread_id": new_tid,
                "source_thread_id": thread_id,
                "status": "no_op",
                "checkpoints_before": count_before,
                "checkpoints_after": count_after,
                "message": (
                    "Nothing new was recorded — the agent already finished here. "
                    "Use Run with an instruction (e.g. 'try again, only Tokyo'), "
                    "or fork from an earlier step before the final answer."
                ),
            }

        return {
            "thread_id": new_tid,
            "source_thread_id": thread_id,
            "status": "completed",
            "checkpoints_before": count_before,
            "checkpoints_after": count_after,
            "result": _safe_json(result),
        }

    # ------------------------------------------------------------------ #
    # Static dashboard files
    # ------------------------------------------------------------------ #

    index_html = _STATIC_DIR / "index.html"
    if _STATIC_DIR.is_dir() and index_html.exists():
        app.mount("/assets", StaticFiles(directory=_STATIC_DIR / "assets"), name="assets")

        @app.get("/{full_path:path}")
        def serve_spa(full_path: str):
            """Serve the SPA — any non-API path returns index.html."""
            file_path = _STATIC_DIR / full_path
            if file_path.is_file():
                return FileResponse(file_path)
            return FileResponse(index_html)

    return app


def serve(
    db: str = "replay.db",
    port: int = 8777,
    host: str = "127.0.0.1",
    graph: CompiledStateGraph | None = None,
) -> None:
    """Launch the dashboard server (blocking).

    Parameters
    ----------
    graph:
        Optional compiled graph.  When provided, the dashboard's "Run"
        button becomes active, letting you execute forks from the UI.
    """
    import uvicorn

    app = create_app(db, graph=graph)
    uvicorn.run(app, host=host, port=port)
