"""FastAPI server for the langgraph-replay dashboard.

Serves two things:
  1. REST API that the React dashboard consumes (``/api/...``)
  2. The pre-built dashboard static files (``/`` catch-all)

When an optional *graph* is supplied to :func:`create_app` or
:func:`serve`, a ``POST /api/threads/{thread_id}/run`` endpoint is
enabled that resumes execution from the thread's latest checkpoint.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from langgraph.checkpoint.base import uuid6
from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer
from langgraph.graph.state import CompiledStateGraph
from pydantic import BaseModel

from langgraph_replay.callbacks import ReplayCallbackHandler
from langgraph_replay.diff import StateDiffEngine
from langgraph_replay.fork import ForkManager
from langgraph_replay.labels import get_label, set_label
from langgraph_replay.schema import get_connection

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


class RestartRequest(BaseModel):
    from_step: int | None = None
    from_checkpoint: str | None = None
    from_last: bool = False
    instruction: str | None = None
    display_name: str | None = None


class ReplayRequest(BaseModel):
    mode: str = "deterministic"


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
    """Build and return the FastAPI application."""
    app = FastAPI(title="langgraph-replay", version="0.1.1")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    conn = get_connection(db_path)
    fork_mgr = ForkManager(db_path, conn=conn)
    _graph = graph
    _replay_handler = ReplayCallbackHandler(db_path)

    def _find_root_workflow(tid: str) -> str:
        """Walk up the parent chain to find the root workflow thread."""
        cur = conn.cursor()
        try:
            visited: set[str] = set()
            current = tid
            while current:
                if current in visited:
                    break
                visited.add(current)
                cur.execute(
                    "SELECT parent_id, thread_type FROM threads WHERE thread_id = ?",
                    (current,),
                )
                row = cur.fetchone()
                if row is None:
                    break
                if row["thread_type"] == "workflow":
                    return current
                if row["parent_id"] is None:
                    break
                current = row["parent_id"]
            return tid
        finally:
            cur.close()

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

    def _resolve_run_input(req: RunRequest | None) -> dict[str, Any]:
        if req is None:
            return {"messages": []}
        if req.instruction and req.instruction.strip():
            return {"messages": [("user", req.instruction.strip())]}
        if req.input:
            return req.input
        return {"messages": []}

    def _thread_row(t_row: dict[str, Any]) -> dict[str, Any]:
        """Build API response for a single thread from a threads table row."""
        tid = t_row["thread_id"]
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
            "parent_id": t_row["parent_id"],
            "thread_type": t_row["thread_type"],
            "display_name": t_row["display_name"],
            "source_checkpoint_id": t_row["source_checkpoint_id"],
            "checkpoint_count": cnt,
            "latest_checkpoint_id": latest["checkpoint_id"] if latest else None,
            "latest_step": meta.get("step"),
            "latest_source": meta.get("source"),
            "created_at": t_row["created_at"],
        }

    # ------------------------------------------------------------------ #
    # API routes
    # ------------------------------------------------------------------ #

    @app.get("/api/capabilities")
    def capabilities():
        return {"run_enabled": _graph is not None}

    @app.get("/api/threads")
    def list_threads(thread_type: str | None = None):
        cur = conn.cursor()
        try:
            if thread_type:
                cur.execute(
                    "SELECT thread_id, parent_id, thread_type, source_checkpoint_id, "
                    "display_name, created_at FROM threads "
                    "WHERE thread_type = ? ORDER BY created_at DESC",
                    (thread_type,),
                )
            else:
                cur.execute(
                    "SELECT thread_id, parent_id, thread_type, source_checkpoint_id, "
                    "display_name, created_at FROM threads ORDER BY created_at DESC"
                )
            rows = [dict(r) for r in cur.fetchall()]
        finally:
            cur.close()

        return [_thread_row(r) for r in rows]

    @app.patch("/api/threads/{thread_id}/label")
    def rename_thread(thread_id: str, req: LabelRequest):
        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT 1 FROM threads WHERE thread_id = ? LIMIT 1",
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
    def list_steps(thread_id: str, raw: bool = False):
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

        if not raw and len(steps) >= 2:
            if steps[0].get("source") == "fork" and steps[1].get("source") == "input":
                steps = [steps[0]] + steps[2:]

        return steps

    def _resolve_checkpoint_row(thread_id: str, checkpoint_id: str):
        """Find a checkpoint, falling back to parent threads for forks."""
        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT type, checkpoint, metadata FROM checkpoints "
                "WHERE thread_id = ? AND checkpoint_id = ?",
                (thread_id, checkpoint_id),
            )
            row = cur.fetchone()
            if row is not None:
                return row

            cur.execute(
                "SELECT parent_id FROM threads WHERE thread_id = ?",
                (thread_id,),
            )
            t_row = cur.fetchone()
            if t_row and t_row["parent_id"]:
                cur.execute(
                    "SELECT type, checkpoint, metadata FROM checkpoints "
                    "WHERE thread_id = ? AND checkpoint_id = ?",
                    (t_row["parent_id"], checkpoint_id),
                )
                return cur.fetchone()
            return None
        finally:
            cur.close()

    @app.get("/api/threads/{thread_id}/steps/{checkpoint_id}/state")
    def get_step_state(thread_id: str, checkpoint_id: str):
        row = _resolve_checkpoint_row(thread_id, checkpoint_id)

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
        def _load_raw_values(cid: str) -> dict[str, Any]:
            row = _resolve_checkpoint_row(thread_id, cid)
            if row is None:
                raise HTTPException(404, f"Checkpoint {cid} not found")
            cp = _serde.loads_typed((row["type"], row["checkpoint"]))
            return cp.get("channel_values", {})

        state_a = _load_raw_values(checkpoint_a)
        state_b = _load_raw_values(checkpoint_b)
        result = StateDiffEngine.diff(state_a, state_b)
        return _safe_json(result)

    @app.post("/api/threads/{thread_id}/fork")
    def create_fork(thread_id: str, req: ForkRequest):
        try:
            config = fork_mgr.fork(
                source_thread=thread_id,
                checkpoint_id=req.checkpoint_id,
                new_thread_id=req.new_thread_id,
                thread_type="branch",
                display_name=req.display_name,
            )
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

        new_tid = config["configurable"]["thread_id"]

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
                    "Use langgraph-replay dev --graph module:factory.",
                )
            input_data = None
            if req.instruction and req.instruction.strip():
                input_data = {"messages": [("user", req.instruction.strip())]}
            count_before = _checkpoint_count(new_tid)
            run_config = {**config, "callbacks": [_replay_handler]}
            try:
                result = _graph.invoke(input_data, run_config)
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

    @app.get("/api/threads/{thread_id}/branches")
    def list_branches(thread_id: str):
        return fork_mgr.list_branches(thread_id)

    @app.get("/api/threads/{thread_id}/executions")
    def list_executions(thread_id: str):
        """List executions for a thread (children with thread_type='execution')."""
        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT t.thread_id, t.parent_id, t.thread_type, t.source_checkpoint_id, "
                "t.display_name, t.created_at, "
                "e.execution_id, e.status, e.input_summary, e.error_message, "
                "e.checkpoints_before, e.checkpoints_after, e.started_at, e.completed_at "
                "FROM threads t "
                "LEFT JOIN executions e ON t.thread_id = e.thread_id "
                "WHERE t.parent_id = ? AND t.thread_type = 'execution' "
                "ORDER BY t.created_at",
                (thread_id,),
            )
            rows = cur.fetchall()
        finally:
            cur.close()

        return [
            {
                "thread_id": r["thread_id"],
                "parent_id": r["parent_id"],
                "display_name": r["display_name"],
                "source_checkpoint_id": r["source_checkpoint_id"],
                "created_at": r["created_at"],
                "execution_id": r["execution_id"],
                "status": r["status"] or "pending",
                "input_summary": r["input_summary"],
                "error_message": r["error_message"],
                "checkpoints_before": r["checkpoints_before"],
                "checkpoints_after": r["checkpoints_after"],
                "started_at": r["started_at"],
                "completed_at": r["completed_at"],
            }
            for r in rows
        ]

    @app.post("/api/threads/{thread_id}/run")
    def run_thread(thread_id: str, req: RunRequest | None = None):
        """Run the graph by forking the thread first, keeping the original immutable.

        Creates a new "execution" thread from the latest checkpoint, executes
        the graph on it, and returns the new thread.  The source thread
        is never modified.
        """
        if _graph is None:
            raise HTTPException(
                501,
                "Run is not available -- the server was started without a graph. "
                "Pass your compiled graph to serve(graph=...) or use "
                "langgraph-replay dev --graph module:factory.",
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

        # Build display name for the execution
        source_label = get_label(conn, thread_id) or thread_id[:10]
        exec_label = f"Run · {source_label}"
        input_summary = None
        if req and req.instruction and req.instruction.strip():
            exec_label = f"Run · {req.instruction.strip()[:40]}"
            input_summary = req.instruction.strip()[:200]

        root_wf = _find_root_workflow(thread_id)

        try:
            fork_config = fork_mgr.fork(
                source_thread=thread_id,
                checkpoint_id=checkpoint_id,
                thread_type="execution",
                display_name=exec_label,
                parent_id=root_wf,
            )
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

        new_tid = fork_config["configurable"]["thread_id"]
        execution_id = str(uuid6())
        now = datetime.now(timezone.utc).isoformat()

        # Record execution as started
        exec_cur = conn.cursor()
        try:
            exec_cur.execute(
                "INSERT INTO executions "
                "(execution_id, thread_id, status, input_summary, started_at) "
                "VALUES (?, ?, 'running', ?, ?)",
                (execution_id, new_tid, input_summary, now),
            )
            conn.commit()
        finally:
            exec_cur.close()

        input_data = _resolve_run_input(req)
        count_before = _checkpoint_count(new_tid)
        run_config = {**fork_config, "callbacks": [_replay_handler]}

        try:
            result = _graph.invoke(input_data, run_config)
        except Exception as exc:
            # Record failure
            fail_cur = conn.cursor()
            try:
                fail_cur.execute(
                    "UPDATE executions SET status = 'failed', error_message = ?, "
                    "completed_at = ? WHERE execution_id = ?",
                    (str(exc)[:500], datetime.now(timezone.utc).isoformat(), execution_id),
                )
                conn.commit()
            finally:
                fail_cur.close()
            raise HTTPException(
                500, f"Graph execution failed: {exc}"
            ) from exc

        count_after = _checkpoint_count(new_tid)
        completed_at = datetime.now(timezone.utc).isoformat()

        has_new_input = bool(req and req.instruction and req.instruction.strip())
        if count_after <= count_before and not has_new_input:
            status = "no_op"
            message = (
                "Nothing new was recorded -- the agent already finished here. "
                "Use Run with an instruction (e.g. 'try again, only Tokyo'), "
                "or fork from an earlier step before the final answer."
            )
        else:
            status = "completed"
            message = None

        # Update execution record
        done_cur = conn.cursor()
        try:
            done_cur.execute(
                "UPDATE executions SET status = ?, checkpoints_before = ?, "
                "checkpoints_after = ?, completed_at = ? WHERE execution_id = ?",
                (status, count_before, count_after, completed_at, execution_id),
            )
            conn.commit()
        finally:
            done_cur.close()

        response: dict[str, Any] = {
            "thread_id": new_tid,
            "source_thread_id": thread_id,
            "execution_id": execution_id,
            "status": status,
            "checkpoints_before": count_before,
            "checkpoints_after": count_after,
        }
        if message:
            response["message"] = message
        if status == "completed":
            response["result"] = _safe_json(result)

        return response

    # ------------------------------------------------------------------ #
    # Restart from checkpoint
    # ------------------------------------------------------------------ #

    @app.post("/api/threads/{thread_id}/restart")
    def restart_thread(thread_id: str, req: RestartRequest):
        """Restart a workflow from any checkpoint with current code.

        Forks from the specified step/checkpoint and re-executes the graph.
        The original thread is never modified.
        """
        if _graph is None:
            raise HTTPException(
                501,
                "Restart requires a graph. Start with: "
                "langgraph-replay dev --graph module:build_graph",
            )

        from langgraph_replay.restart import RestartEngine

        engine = RestartEngine(db_path, _graph, conn=conn)
        try:
            result = engine.restart(
                thread_id,
                from_step=req.from_step,
                from_checkpoint=req.from_checkpoint,
                from_last=req.from_last,
                instruction=req.instruction,
                display_name=req.display_name,
            )
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

        return {
            "thread_id": result.new_thread_id,
            "source_thread_id": result.source_thread_id,
            "source_step": result.source_step,
            "source_checkpoint_id": result.source_checkpoint_id,
            "execution_id": result.execution_id,
            "status": result.status,
            "steps_executed": result.steps_executed,
            "error": result.error,
        }

    @app.post("/api/threads/{thread_id}/replay")
    def replay_thread(thread_id: str, req: ReplayRequest):
        """Run a deterministic or regression replay against a recorded thread.

        Returns a divergence report comparing the replayed execution
        against the original recorded checkpoints.
        """
        if _graph is None:
            raise HTTPException(
                501,
                "Replay requires a graph. Start with: "
                "langgraph-replay dev --graph module:build_graph",
            )

        if req.mode not in ("deterministic", "regression"):
            raise HTTPException(400, f"Invalid mode: {req.mode!r}. Use 'deterministic' or 'regression'.")

        from langgraph_replay.replay import ReplayRunner

        runner = ReplayRunner(db_path, _graph, conn=conn)
        report = runner.replay(thread_id, mode=req.mode)

        return {
            "thread_id": report.thread_id,
            "replay_thread_id": report.replay_thread_id,
            "mode": report.mode,
            "passed": report.passed,
            "summary": report.summary(),
            "total_steps": report.total_steps,
            "matched_steps": report.matched_steps,
            "diverged_steps": report.diverged_steps,
            "error": report.error,
            "steps": [
                {
                    "step_index": s.step_index,
                    "node_name": s.node_name,
                    "matched": s.matched,
                    "differences": s.differences,
                }
                for s in report.steps
            ],
        }

    @app.get("/api/threads/{thread_id}/steps-list")
    def list_steps_for_restart(thread_id: str):
        """List steps with index info for the restart picker."""
        cur = conn.cursor()
        try:
            cur.execute(
                "SELECT c.checkpoint_id, c.metadata, "
                "r.step_index, r.node_name "
                "FROM checkpoints c "
                "LEFT JOIN replay_meta r ON "
                "  c.thread_id = r.thread_id AND c.checkpoint_ns = r.checkpoint_ns "
                "  AND c.checkpoint_id = r.checkpoint_id "
                "WHERE c.thread_id = ? AND c.checkpoint_ns = '' "
                "ORDER BY c.checkpoint_id ASC",
                (thread_id,),
            )
            rows = cur.fetchall()
        finally:
            cur.close()

        steps = []
        for i, row in enumerate(rows):
            meta = json.loads(row["metadata"])
            steps.append({
                "index": i,
                "checkpoint_id": row["checkpoint_id"],
                "node_name": row["node_name"] or meta.get("source", "?"),
                "step": meta.get("step"),
            })
        return steps

    # ------------------------------------------------------------------ #
    # Static dashboard files
    # ------------------------------------------------------------------ #

    index_html = _STATIC_DIR / "index.html"
    if _STATIC_DIR.is_dir() and index_html.exists():
        app.mount("/assets", StaticFiles(directory=_STATIC_DIR / "assets"), name="assets")

        @app.get("/{full_path:path}")
        def serve_spa(full_path: str):
            """Serve the SPA -- any non-API path returns index.html."""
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
    """Launch the dashboard server (blocking)."""
    import uvicorn

    app = create_app(db, graph=graph)
    uvicorn.run(app, host=host, port=port)
