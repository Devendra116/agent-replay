"""CLI entry point for agent-replay.

Usage::

    agent-replay dev                          # defaults: ./replay.db, port 8777
    agent-replay dev --db my.db --port 9000

    # Enable the "Run" button in the dashboard by providing a graph:
    agent-replay dev --db my.db --graph my_agent:build_graph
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
