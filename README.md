# agent-replay

Forkable deterministic replay engine for LangGraph agents.

Drop in a checkpointer, get a web UI showing every execution step, state
diffs between steps, and a "fork from here" button. One line to integrate,
zero behavior changes.

## Install

```bash
pip install agent-replay
```

## Quick Start

### 1. Add to your agent (one line)

```python
from agent_replay import ReplayCheckpointer

checkpointer = ReplayCheckpointer()          # creates ./replay.db
graph = workflow.compile(checkpointer=checkpointer)
graph.invoke({"messages": [...]}, {"configurable": {"thread_id": "run-1"}})
```

### 2. View the dashboard

```bash
agent-replay dev
```

Open http://localhost:8777 — browse executions, inspect state at each step,
view diffs, and fork from any point.

## Features

- **Fork from any step** — click "Fork from here" in the dashboard or use
  the SDK to create a new execution branch from any checkpoint.
- **State diff visualization** — see exactly what changed between steps,
  with special handling for LangChain message lists.
- **One-line integration** — `ReplayCheckpointer()` is a standard
  LangGraph checkpointer. No behavior changes to your agent.
- **Works with all LangGraph agents** — `StateGraph`, `create_agent`,
  `create_react_agent`, subgraphs, interrupts.

## SDK API

```python
from agent_replay import (
    ReplayCheckpointer,     # drop-in LangGraph checkpointer
    ReplayCallbackHandler,  # optional: captures LLM/tool events
    StateDiffEngine,        # compute diffs between states
    ForkManager,            # create forks programmatically
    serve,                  # launch dashboard server
)
```

## Run forks from the dashboard

Pass your compiled graph to the dashboard server and the UI gets **Run**
and **Fork & Run** buttons:

```bash
# Via CLI — point --graph at a module:callable that returns a compiled graph
agent-replay dev --db replay.db --graph my_agent:build_graph
```

```python
# Or from code
from agent_replay import serve
graph = build_graph()  # your compiled LangGraph
serve(db="replay.db", graph=graph)
```

Now in the dashboard you can:
- **Run** — re-execute the selected thread from its latest checkpoint
- **Fork with instruction** — branch from a step and steer the agent with a new message
- **Fork & Run** — fork from the selected step *and* immediately run the new branch
- **Rename** runs/forks in the sidebar for clearer labels
- **Runs** and **Forks** are listed in separate panels (forks are always separate `thread_id`s in the DB)

## Fork programmatically

```python
from agent_replay import ReplayCheckpointer
from agent_replay.fork import ForkManager

cp = ReplayCheckpointer()
fm = ForkManager(cp.db_path, conn=cp._conn)

fork_config = fm.fork(
    source_thread="run-1",
    checkpoint_id="<checkpoint-id>",
)
graph.invoke(None, fork_config)  # continues from that step
```

## Examples

The `examples/` directory has a Poetry project ready to go:

```bash
cd examples
poetry install
poetry run python basic_agent.py        # no API keys needed
poetry run agent-replay dev --db replay.db

# Enable Run button in the dashboard:
poetry run agent-replay dev --db replay.db --graph basic_agent:build_graph
```

There's also a chat agent example with tools (requires an OpenAI key):

```bash
export OPENAI_API_KEY=sk-...
poetry run python chat_agent.py
poetry run agent-replay dev --db chat_replay.db --graph chat_agent:build_graph
```

## Development

```bash
# SDK
cd packages/sdk
pip install -e .

# Dashboard (dev mode with hot reload)
cd packages/dashboard
npm install
npm run dev      # proxies /api to localhost:8777

# Build dashboard into SDK
npm run build    # outputs to packages/sdk/agent_replay/static/
```

## Architecture

```
agent code  ──▶  ReplayCheckpointer  ──▶  SQLite (WAL mode)
                                              ▲
agent-replay dev  ──▶  FastAPI + React  ──────┘
```

Two processes, one SQLite file, zero coordination.
