"""
langgraph-replay example — chat agent with tools.

This is a normal LangGraph agent. The only langgraph-replay additions are:
  - ReplayCheckpointer (replaces the default checkpointer)
  - ReplayCallbackHandler (records LLM calls + tool invocations)

That's it. After running, everything is in chat_replay.db — open the
dashboard or replay from the CLI.

Setup:
    cd examples/
    poetry install
    cp .env.example .env    # any OpenAI-compatible key

Run:
    poetry run python chat_agent.py

Dashboard:
    poetry run langgraph-replay dev --db chat_replay.db --graph chat_agent:build_graph
    → http://localhost:8777

Replay:
    poetry run langgraph-replay replay --db chat_replay.db --graph chat_agent:build_graph --thread chat-1 --mode deterministic
    poetry run langgraph-replay replay --db chat_replay.db --graph chat_agent:build_graph --thread chat-1 --mode regression
"""

from __future__ import annotations

from typing import Annotated, TypedDict

from dotenv import load_dotenv
from langchain_core.messages import AnyMessage
from langgraph.graph import StateGraph, add_messages
from langgraph.prebuilt import ToolNode

load_dotenv()

from langgraph_replay import ReplayCallbackHandler, ReplayCheckpointer  # noqa: E402

DB_PATH = "chat_replay.db"


# ─── State ───────────────────────────────────────────────────────────────────

class ChatState(TypedDict):
    messages: Annotated[list[AnyMessage], add_messages]


# ─── Tools ───────────────────────────────────────────────────────────────────

def get_weather(city: str) -> str:
    """Return current weather for a city."""
    data = {
        "london": "Cloudy, 15°C",
        "tokyo": "Sunny, 28°C",
        "new york": "Rainy, 18°C",
        "paris": "Partly cloudy, 20°C",
    }
    return data.get(city.lower(), f"No weather data available for {city}.")


def calculate(expression: str) -> str:
    """Evaluate a simple math expression."""
    try:
        return str(eval(expression))  # noqa: S307
    except Exception as exc:
        return f"Error: {exc}"


tools = [get_weather, calculate]


# ─── Graph ───────────────────────────────────────────────────────────────────

def build_graph():
    from langchain_openai import ChatOpenAI

    checkpointer = ReplayCheckpointer(db_path=DB_PATH)
    handler = ReplayCallbackHandler(DB_PATH)

    llm = ChatOpenAI(
        base_url="https://api.asi1.ai/v1",
        model="asi1-mini",
        temperature=0,
    ).bind_tools(tools)

    tool_node = ToolNode(tools)

    def call_model(state: ChatState) -> dict:
        return {"messages": [llm.invoke(state["messages"])]}

    def should_continue(state: ChatState) -> str:
        last = state["messages"][-1]
        if hasattr(last, "tool_calls") and last.tool_calls:
            return "tools"
        return "__end__"

    builder = StateGraph(ChatState)
    builder.add_node("model", call_model)
    builder.add_node("tools", tool_node)
    builder.add_edge("__start__", "model")
    builder.add_conditional_edges("model", should_continue, {"tools": "tools", "__end__": "__end__"})
    builder.add_edge("tools", "model")

    graph = builder.compile(checkpointer=checkpointer)
    return graph, checkpointer, handler


# ─── Run ─────────────────────────────────────────────────────────────────────

def main():
    graph, checkpointer, handler = build_graph()

    print("Recording conversations...\n")

    result1 = graph.invoke(
        {"messages": [("user", "What's the weather in Tokyo and London?")]},
        {"configurable": {"thread_id": "chat-1"}, "callbacks": [handler]},
    )

    result2 = graph.invoke(
        {"messages": [("user", "What is 42 * 17 + 3?")]},
        {"configurable": {"thread_id": "chat-2"}, "callbacks": [handler]},
    )

    # Print what happened
    for thread, result in [("chat-1", result1), ("chat-2", result2)]:
        print(f"  [{thread}]")
        for msg in result["messages"]:
            role = getattr(msg, "type", "?")
            content = getattr(msg, "content", "") or ""
            if content:
                print(f"    {role}: {str(content)[:100]}")
        print()

    print(f"Saved to {DB_PATH}\n")
    print("Next steps:")
    print(f"  langgraph-replay dev --db {DB_PATH} --graph chat_agent:build_graph")
    print(f"  langgraph-replay replay --db {DB_PATH} --graph chat_agent:build_graph --thread chat-1 --mode deterministic")


if __name__ == "__main__":
    main()
