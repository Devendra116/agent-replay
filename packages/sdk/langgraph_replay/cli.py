"""CLI entry point for langgraph-replay.

Usage::

    langgraph-replay dev                          # defaults: ./replay.db, port 8777
    langgraph-replay dev --db my.db --port 9000

    # Enable the "Run" button in the dashboard by providing a graph:
    langgraph-replay dev --db my.db --graph my_agent:build_graph

    # Restart a workflow from a specific step:
    langgraph-replay replay --db my.db --graph my_agent:build_graph --thread chat-1 --from-step 3

    # Restart from the last checkpoint:
    langgraph-replay replay --db my.db --graph my_agent:build_graph --thread chat-1 --from-last
"""

from __future__ import annotations

import importlib
import sys

import click


def _import_graph(spec: str):
    """Import a graph factory from a ``module:callable`` specification.

    The callable should return a compiled LangGraph graph (or a tuple
    whose first element is the graph, which is common for factories that
    also return a checkpointer).
    """
    if ":" not in spec:
        raise click.BadParameter(
            f"Expected 'module:callable' format, got {spec!r}",
            param_hint="--graph",
        )
    module_path, attr_name = spec.rsplit(":", 1)

    # Allow importing from cwd
    if "" not in sys.path:
        sys.path.insert(0, "")

    try:
        mod = importlib.import_module(module_path)
    except ImportError as exc:
        raise click.BadParameter(
            f"Cannot import module {module_path!r}: {exc}",
            param_hint="--graph",
        ) from exc

    factory = getattr(mod, attr_name, None)
    if factory is None:
        raise click.BadParameter(
            f"Module {module_path!r} has no attribute {attr_name!r}",
            param_hint="--graph",
        )

    result = factory()

    # Support factories that return (graph, checkpointer) or (graph, checkpointer, handler)
    if isinstance(result, tuple):
        return result[0]
    return result


@click.group()
def main() -> None:
    """langgraph-replay – forkable deterministic replay for LangGraph."""


@main.command()
@click.option("--db", default="replay.db", show_default=True, help="Path to the SQLite database.")
@click.option("--port", default=8777, show_default=True, type=int, help="Port to serve on.")
@click.option("--host", default="127.0.0.1", show_default=True, help="Host to bind to.")
@click.option(
    "--graph",
    default=None,
    help="Python import path to a graph factory (module:callable). "
    "Enables the 'Run' button in the dashboard.",
)
def dev(db: str, port: int, host: str, graph: str | None) -> None:
    """Start the langgraph-replay dashboard server."""
    from langgraph_replay.server import serve

    compiled_graph = None
    if graph:
        compiled_graph = _import_graph(graph)
        click.echo(f"  Graph loaded from {graph} — Run button enabled")

    click.echo(f"langgraph-replay dev  →  http://{host}:{port}  (db: {db})")
    serve(db=db, port=port, host=host, graph=compiled_graph)


@main.command()
@click.option("--db", default="replay.db", show_default=True, help="Path to the SQLite database.")
@click.option(
    "--graph",
    required=True,
    help="Python import path to a graph factory (module:callable).",
)
@click.option("--thread", "thread_id", default=None, help="Thread ID to restart from. Omit to list available threads.")
@click.option("--from-step", "from_step", default=None, type=int, help="Zero-based step index to restart from.")
@click.option("--from-last", "from_last", is_flag=True, default=False, help="Restart from the last checkpoint.")
@click.option("--instruction", default=None, help="Inject a new user instruction for the restarted run.")
@click.option("--list-steps", "list_steps", is_flag=True, default=False, help="List steps for the given thread and exit.")
@click.option(
    "--mode",
    type=click.Choice(["restart", "deterministic", "regression"]),
    default="restart",
    show_default=True,
    help="Replay mode: restart (re-run with current code), "
    "deterministic (recorded LLM + tool responses), "
    "regression (live LLM + recorded tool outputs).",
)
def replay(
    db: str,
    graph: str,
    thread_id: str | None,
    from_step: int | None,
    from_last: bool,
    instruction: str | None,
    list_steps: bool,
    mode: str,
) -> None:
    """Replay or restart a workflow from any recorded checkpoint.

    Modes:

      restart      Re-run with current code from a checkpoint (default)

      deterministic  Replay with recorded LLM/tool responses — verifies
                     identical execution

      regression   Live LLM + recorded tool outputs — detects where
                   model/prompt changes affect routing
    """
    compiled_graph = _import_graph(graph)

    if not thread_id:
        from langgraph_replay.restart import RestartEngine
        engine = RestartEngine(db, compiled_graph)
        threads = engine.list_threads()
        if not threads:
            click.echo("No workflow threads found in the database.")
            raise SystemExit(1)
        click.echo("Available threads:\n")
        for t in threads:
            name = t.get("display_name") or t["thread_id"]
            steps = t.get("step_count", "?")
            click.echo(f"  {t['thread_id']}")
            click.echo(f"    name: {name}  |  steps: {steps}")
        click.echo("\nUse --thread <id> to select one.")
        return

    if list_steps:
        from langgraph_replay.restart import RestartEngine
        engine = RestartEngine(db, compiled_graph)
        steps = engine.list_steps(thread_id)
        if not steps:
            click.echo(f"No steps found for thread {thread_id!r}.")
            raise SystemExit(1)
        click.echo(f"Steps for {thread_id}:\n")
        for s in steps:
            click.echo(f"  [{s['index']}]  {s['node_name']}  (checkpoint: {s['checkpoint_id'][:12]}…)")
        click.echo("\nUse --from-step <index> to restart from a step.")
        return

    # -- deterministic / regression modes ----------------------------------
    if mode in ("deterministic", "regression"):
        from langgraph_replay.replay import ReplayRunner

        click.echo(f"Replaying {thread_id} in {mode} mode…")
        runner = ReplayRunner(db, compiled_graph)
        report = runner.replay(thread_id, mode=mode)

        click.echo()
        if report.passed:
            click.secho(f"  ✓ {report.summary()}", fg="green", bold=True)
        elif report.error:
            click.secho(f"  ✗ {report.summary()}", fg="red", bold=True)
        else:
            click.secho(f"  ⚠ {report.summary()}", fg="yellow", bold=True)
            for step in report.steps:
                if not step.matched:
                    click.echo(f"\n    Step {step.step_index} ({step.node_name}):")
                    for diff in step.differences:
                        click.echo(f"      - {diff}")
        return

    # -- restart mode (default) -------------------------------------------
    if from_step is None and not from_last:
        from langgraph_replay.restart import RestartEngine
        engine = RestartEngine(db, compiled_graph)
        steps = engine.list_steps(thread_id)
        if not steps:
            click.echo(f"No steps found for thread {thread_id!r}.")
            raise SystemExit(1)
        click.echo(f"Steps for {thread_id}:\n")
        for s in steps:
            click.echo(f"  [{s['index']}]  {s['node_name']}  (checkpoint: {s['checkpoint_id'][:12]}…)")
        click.echo("\nUse --from-step <index> or --from-last to restart.")
        return

    from langgraph_replay.restart import RestartEngine
    engine = RestartEngine(db, compiled_graph)

    click.echo(f"Restarting {thread_id} from step {from_step if from_step is not None else 'last'}…")
    if instruction:
        click.echo(f"  instruction: {instruction}")

    try:
        result = engine.restart(
            thread_id,
            from_step=from_step,
            from_last=from_last,
            instruction=instruction,
        )
    except ValueError as exc:
        click.secho(f"\n  ✗ {exc}", fg="red")
        raise SystemExit(1)

    click.echo()
    if result.status == "completed":
        click.secho("  ✓ Completed", fg="green", bold=True)
        click.echo(f"    New thread: {result.new_thread_id}")
        click.echo(f"    Steps executed: {result.steps_executed}")
        click.echo(f"    Source: {result.source_thread_id} @ step {result.source_step}")
    elif result.status == "failed":
        click.secho("  ✗ Failed", fg="red", bold=True)
        click.echo(f"    Error: {result.error}")
        click.echo(f"    New thread: {result.new_thread_id}")
    elif result.status == "no_op":
        click.secho("  ○ No-op", fg="yellow")
        click.echo("    The agent was already finished at this step.")
        click.echo("    Try --from-step with an earlier step, or use --instruction.")

    click.echo("\n  View in dashboard:")
    click.echo(f"    langgraph-replay dev --db {db} --graph {graph}")
    click.echo(f"    → http://127.0.0.1:8777/?thread={result.new_thread_id}")
