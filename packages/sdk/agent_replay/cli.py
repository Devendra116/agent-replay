"""CLI entry point for agent-replay.

Usage::

    agent-replay dev                          # defaults: ./replay.db, port 8777
    agent-replay dev --db my.db --port 9000

    # Enable the "Run" button in the dashboard by providing a graph:
    agent-replay dev --db my.db --graph my_agent:build_graph

    # Restart a workflow from a specific step:
    agent-replay replay --db my.db --graph my_agent:build_graph --thread chat-1 --from-step 3

    # Restart from the last checkpoint:
    agent-replay replay --db my.db --graph my_agent:build_graph --thread chat-1 --from-last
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
    """agent-replay – forkable deterministic replay for LangGraph."""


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
    """Start the agent-replay dashboard server."""
    from agent_replay.server import serve

    compiled_graph = None
    if graph:
        compiled_graph = _import_graph(graph)
        click.echo(f"  Graph loaded from {graph} — Run button enabled")

    click.echo(f"agent-replay dev  →  http://{host}:{port}  (db: {db})")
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
def replay(
    db: str,
    graph: str,
    thread_id: str | None,
    from_step: int | None,
    from_last: bool,
    instruction: str | None,
    list_steps: bool,
) -> None:
    """Restart a workflow from any recorded checkpoint.

    Re-runs the graph from a saved state using your current code.
    The original thread is never modified -- a new execution thread is created.
    """
    from agent_replay.restart import RestartEngine

    compiled_graph = _import_graph(graph)
    engine = RestartEngine(db, compiled_graph)

    if not thread_id:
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
        click.echo(f"\nUse --thread <id> to select one.")
        return

    if list_steps:
        steps = engine.list_steps(thread_id)
        if not steps:
            click.echo(f"No steps found for thread {thread_id!r}.")
            raise SystemExit(1)
        click.echo(f"Steps for {thread_id}:\n")
        for s in steps:
            click.echo(f"  [{s['index']}]  {s['node_name']}  (checkpoint: {s['checkpoint_id'][:12]}…)")
        click.echo(f"\nUse --from-step <index> to restart from a step.")
        return

    if from_step is None and not from_last:
        steps = engine.list_steps(thread_id)
        if not steps:
            click.echo(f"No steps found for thread {thread_id!r}.")
            raise SystemExit(1)
        click.echo(f"Steps for {thread_id}:\n")
        for s in steps:
            click.echo(f"  [{s['index']}]  {s['node_name']}  (checkpoint: {s['checkpoint_id'][:12]}…)")
        click.echo(f"\nUse --from-step <index> or --from-last to restart.")
        return

    click.echo(f"Restarting {thread_id} from step {from_step if from_step is not None else 'last'}…")
    if instruction:
        click.echo(f"  instruction: {instruction}")

    result = engine.restart(
        thread_id,
        from_step=from_step,
        from_last=from_last,
        instruction=instruction,
    )

    click.echo()
    if result.status == "completed":
        click.secho(f"  ✓ Completed", fg="green", bold=True)
        click.echo(f"    New thread: {result.new_thread_id}")
        click.echo(f"    Steps executed: {result.steps_executed}")
        click.echo(f"    Source: {result.source_thread_id} @ step {result.source_step}")
    elif result.status == "failed":
        click.secho(f"  ✗ Failed", fg="red", bold=True)
        click.echo(f"    Error: {result.error}")
        click.echo(f"    New thread: {result.new_thread_id}")
    elif result.status == "no_op":
        click.secho(f"  ○ No-op", fg="yellow")
        click.echo(f"    The agent was already finished at this step.")
        click.echo(f"    Try --from-step with an earlier step, or use --instruction.")

    click.echo(f"\n  View in dashboard:")
    click.echo(f"    agent-replay dev --db {db} --graph {graph}")
    click.echo(f"    → http://127.0.0.1:8777/?thread={result.new_thread_id}")
