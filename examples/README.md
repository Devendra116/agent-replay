# Example

A LangGraph chat agent with tools. langgraph-replay records every LLM call and
tool invocation (`ReplayCallbackHandler`). After one run you can replay
deterministically (zero API calls) or in regression mode (real LLM, recorded
tools) to detect routing drift.

Run all commands below from this directory (`examples/`) so `chat_agent:build_graph` imports correctly.

## Setup

```bash
cd examples/
poetry install
cp .env.example .env   # any OpenAI-compatible key
```

## Run

```bash
poetry run python chat_agent.py
```

## Dashboard

```bash
poetry run langgraph-replay dev --db chat_replay.db --graph chat_agent:build_graph
# → http://127.0.0.1:8777
```

## Replay

```bash
# Deterministic — zero API calls, instant, verify routing logic
poetry run langgraph-replay replay \
  --db chat_replay.db --graph chat_agent:build_graph \
  --thread chat-1 --mode deterministic

# Regression — real LLM + recorded tools, detect if routing changed
poetry run langgraph-replay replay \
  --db chat_replay.db --graph chat_agent:build_graph \
  --thread chat-1 --mode regression
```
