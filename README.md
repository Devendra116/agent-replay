<p align="center">
  <img src="docs/logo.svg" alt="LangGraph Replay" width="80" height="80" />
</p>

<h1 align="center">langgraph-replay</h1>

<p align="center">
  <strong>Time-travel debugging for LangGraph agents.</strong><br/>
  Record every step. Replay without API calls. Fork from any checkpoint. Catch regressions before they ship.
</p>

<p align="center">
  <a href="https://pypi.org/project/langgraph-replay/"><img src="https://img.shields.io/pypi/v/langgraph-replay.svg" alt="PyPI" /></a>
  <a href="https://pypi.org/project/langgraph-replay/"><img src="https://img.shields.io/pypi/pyversions/langgraph-replay.svg" alt="Python" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License" /></a>
</p>

https://github.com/user-attachments/assets/6aae995a-bd3f-43df-9a9f-e2628b7e2dc3

---

## Why langgraph-replay?

LLM agents are non-deterministic. A prompt tweak or model upgrade can silently break routing logic, and you only find out in production. **langgraph-replay** gives you a local, zero-config way to:

- **See exactly what happened** — every LangGraph step stored in a single SQLite file with full state snapshots.
- **Replay without burning tokens** — deterministic mode substitutes recorded LLM responses and tool outputs. No API calls, instant execution.
- **Catch regressions** — regression mode sends real prompts to your LLM but uses recorded tool outputs. If the agent takes a different path, you'll know.
- **Fork and explore** — branch from any checkpoint, tweak inputs, and re-run downstream steps.

One `pip install`, one `.db` file, a built-in dashboard. No infrastructure.

## Install

```bash
pip install langgraph-replay
```

Requires Python 3.10+.

## Quick start

```python
from langgraph_replay import ReplayCheckpointer, ReplayCallbackHandler

checkpointer = ReplayCheckpointer(db_path="replay.db")
handler = ReplayCallbackHandler("replay.db")

graph = workflow.compile(checkpointer=checkpointer)
graph.invoke(
    {"messages": [("user", "What's the weather in Tokyo?")]},
    {"configurable": {"thread_id": "run-1"}, "callbacks": [handler]},
)
```

Launch the dashboard:

```bash
langgraph-replay dev --db replay.db --graph my_agent:build_graph
# → http://127.0.0.1:8777
```

## Features

| Feature | Description |
|---|---|
| **Checkpoint timeline** | Every LangGraph step persisted to SQLite with full state and metadata |
| **State diffs** | Message-level and tool-call diffs between any two steps |
| **Fork** | Branch from any checkpoint and re-execute with modified inputs |
| **Re-run / Restart** | Re-execute from step 0 or any mid-run checkpoint with current code |
| **Deterministic replay** | Recorded LLM + tools — no API calls, instant verification |
| **Regression replay** | Live LLM + recorded tools — detect routing drift after prompt changes |
| **Built-in dashboard** | React UI for timeline visualization, diffs, forking, and replay |

## Examples

```bash
make examples
cd examples
cp .env.example .env   # OpenAI-compatible API key
poetry run python chat_agent.py
poetry run langgraph-replay dev --db chat_replay.db --graph chat_agent:build_graph
# → http://127.0.0.1:8777
```

Or from the repo root after the agent run: `make dev`.

See [`examples/`](examples/) for a chat agent with tools and replay walkthrough.

## Development

```bash
make help          # available targets
make install-dev   # editable SDK install with dev extras
make lint          # ruff + dashboard typecheck
make test          # pytest
make build         # UI bundle + Python wheel
```

## Release

Push a semver tag (`v0.1.0`, `v1.2.3`, …) → GitHub Actions builds the dashboard, packages the wheel, and publishes to PyPI via trusted publishing.

See [`packages/sdk/PUBLISHING.md`](packages/sdk/PUBLISHING.md) for setup details.

## Repo layout

| Path | Description |
|---|---|
| [`packages/sdk/`](packages/sdk/) | Python package published to PyPI — full API reference in its [README](packages/sdk/README.md) |
| [`packages/dashboard/`](packages/dashboard/) | React debugger UI (bundled into the wheel) |
| [`examples/`](examples/) | Sample agents you can run immediately |

## License

MIT — see [LICENSE](LICENSE).
