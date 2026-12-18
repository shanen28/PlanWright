"""The agent as a LangGraph state machine: llm -> (tools -> llm)* -> end."""

from collections.abc import AsyncIterator
from typing import Any, Literal, TypedDict

from langgraph.graph import END, StateGraph

from app.agent.llm import LLM
from app.agent.prompts import SYSTEM, scene_summary
from app.agent.tools import TOOL_DEFS, AgentTools


class AgentState(TypedDict):
    messages: list[dict[str, Any]]
    pending: list[dict[str, Any]]  # tool calls from the last model turn
    steps: int
    text: str
    events: list[dict[str, Any]]  # produced by the last node, drained by the runner


def build_graph(llm: LLM, tools: AgentTools, max_steps: int) -> Any:
    async def call_llm(state: AgentState) -> dict[str, Any]:
        res = await llm.complete(SYSTEM, state["messages"], TOOL_DEFS)
        blocks: list[dict[str, Any]] = []
        if res.text:
            blocks.append({"type": "text", "text": res.text})
        for c in res.tool_calls:
            blocks.append({"type": "tool_use", "id": c.id, "name": c.name, "input": c.input})
        events: list[dict[str, Any]] = []
        if res.text:
            events.append({"type": "assistant", "text": res.text})
        return {
            "messages": [*state["messages"], {"role": "assistant", "content": blocks}],
            "pending": [{"id": c.id, "name": c.name, "input": c.input} for c in res.tool_calls],
            "steps": state["steps"] + 1,
            "text": res.text or state["text"],
            "events": events,
        }

    async def run_tools(state: AgentState) -> dict[str, Any]:
        results: list[dict[str, Any]] = []
        events: list[dict[str, Any]] = []
        for call in state["pending"]:
            before = len(tools.staged_ops)
            text, is_error = await tools.run(call["name"], call["input"])
            results.append(
                {"type": "tool_result", "tool_use_id": call["id"], "content": text, "is_error": is_error}
            )
            events.append({"type": "tool", "name": call["name"], "ok": not is_error})
            if len(tools.staged_ops) > before:
                events.append(
                    {"type": "proposal", "ops": tools.staged_ops[before:], "summary": tools.summaries[-1]}
                )
        return {
            "messages": [*state["messages"], {"role": "user", "content": results}],
            "pending": [],
            "events": events,
        }

    def route(state: AgentState) -> Literal["tools", "end"]:
        return "tools" if state["pending"] and state["steps"] < max_steps else "end"

    g = StateGraph(AgentState)
    g.add_node("llm", call_llm)
    g.add_node("tools", run_tools)
    g.set_entry_point("llm")
    g.add_conditional_edges("llm", route, {"tools": "tools", "end": END})
    g.add_edge("tools", "llm")
    return g.compile()


async def run_agent(
    llm: LLM, tools: AgentTools, prompt: str, level_id: str | None, max_steps: int
) -> AsyncIterator[dict[str, Any]]:
    """Yields UI events; the last is always `done` with every accepted op."""
    graph = build_graph(llm, tools, max_steps)
    focus = f" The user is editing level {level_id}." if level_id else ""
    state: AgentState = {
        "messages": [
            {"role": "user", "content": f"{scene_summary(tools.scene)}{focus}\n\nRequest: {prompt}"}
        ],
        "pending": [],
        "steps": 0,
        "text": "",
        "events": [],
    }
    final_text = ""
    async for update in graph.astream(state, stream_mode="updates"):
        for node_state in update.values():
            for ev in node_state.get("events", []):
                yield ev
            final_text = node_state.get("text", final_text) or final_text
    yield {"type": "done", "ops": tools.staged_ops, "text": final_text}
