"""Backend with a scripted model, for browser end-to-end runs without an API key.

    uv run uvicorn tests.e2e_server:app --port 8000

Whatever the user asks, the "model" draws a 5 x 4 m room of four walls with a door, then summarises.
"""

import os
from typing import Any

from app.agent.llm import LLMResponse, ToolCall
from app.main import AgentDeps, app, get_agent_deps
from app.verifier_client import VerifierClient


def _wall(i: int, a: tuple[float, float], b: tuple[float, float]) -> dict[str, Any]:
    return {
        "op": "add",
        "object": {
            "id": f"e2e-wall-{i}", "levelId": "L0", "type": "wall",
            "start": {"x": a[0], "y": a[1]}, "end": {"x": b[0], "y": b[1]},
            "thickness": 0.2, "height": 2.7,
        },
    }  # fmt: skip


class ScriptedLLM:
    def __init__(self) -> None:
        self.turn = 0

    async def complete(
        self, system: str, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> LLMResponse:
        self.turn += 1
        if self.turn == 1:
            pts = [(0.0, 0.0), (5.0, 0.0), (5.0, 4.0), (0.0, 4.0)]
            ops = [_wall(i, pts[i], pts[(i + 1) % 4]) for i in range(4)]
            return LLMResponse(
                text="Drawing the walls.",
                tool_calls=[ToolCall("c1", "propose_ops", {"ops": ops, "summary": "4 walls"})],
            )
        if self.turn == 2:
            door = {
                "op": "add",
                "object": {
                    "id": "e2e-door", "levelId": "L0", "type": "opening", "kind": "door",
                    "wallId": "e2e-wall-0", "offset": 2, "width": 0.9, "height": 2.1, "sill": 0,
                },
            }  # fmt: skip
            return LLMResponse(
                tool_calls=[ToolCall("c2", "propose_ops", {"ops": [door], "summary": "door"})]
            )
        return LLMResponse(text="Added a 5 x 4 m room with a door.")


def _deps() -> AgentDeps:
    return AgentDeps(
        llm=ScriptedLLM(),
        verifier=VerifierClient(os.environ.get("VERIFIER_URL", "http://localhost:4001")),
        max_steps=8,
    )


app.dependency_overrides[get_agent_deps] = _deps
