import json
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.agent.llm import LLMResponse, ToolCall
from app.main import SCHEMA_VERSION, AgentDeps, app, get_agent_deps
from app.verifier_client import VerifierClient

EMPTY_SCENE: dict[str, Any] = {
    "schemaVersion": SCHEMA_VERSION,
    "levels": [{"id": "L0", "name": "Ground", "elevation": 0}],
    "objects": {},
}


def wall(id_: str, x2: float, y2: float) -> dict[str, Any]:
    return {
        "op": "add",
        "object": {
            "id": id_, "levelId": "L0", "type": "wall",
            "start": {"x": 0, "y": 0}, "end": {"x": x2, "y": y2},
            "thickness": 0.2, "height": 2.7,
        },
    }  # fmt: skip


class ScriptedLLM:
    """Plays back canned responses and records what the agent sent."""

    def __init__(self, *responses: LLMResponse) -> None:
        self.responses = list(responses)
        self.seen: list[list[dict[str, Any]]] = []

    async def complete(
        self, system: str, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> LLMResponse:
        self.seen.append(json.loads(json.dumps(messages)))
        return self.responses.pop(0)


def propose(call_id: str, *ops: dict[str, Any]) -> LLMResponse:
    return LLMResponse(
        tool_calls=[ToolCall(call_id, "propose_ops", {"ops": list(ops), "summary": "test change"})]
    )


def sse(body: str) -> list[dict[str, Any]]:
    return [json.loads(line[5:]) for line in body.splitlines() if line.startswith("data:")]


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def use(verifier_url: str, llm: ScriptedLLM, max_steps: int = 8) -> None:
    app.dependency_overrides[get_agent_deps] = lambda: AgentDeps(
        llm=llm, verifier=VerifierClient(verifier_url), max_steps=max_steps
    )


@pytest.fixture(autouse=True)
def _clean() -> Any:
    yield
    app.dependency_overrides.clear()


def run(client: TestClient, prompt: str = "draw a wall") -> httpx.Response:
    return client.post("/agent/run", json={"scene": EMPTY_SCENE, "prompt": prompt, "level_id": "L0"})


def test_accepted_proposal_is_streamed_and_returned(client: TestClient, verifier_url: str) -> None:
    llm = ScriptedLLM(propose("c1", wall("w1", 4, 0)), LLMResponse(text="Added a 4 m wall."))
    use(verifier_url, llm)
    events = sse(run(client).text)
    kinds = [e["type"] for e in events]
    assert kinds == ["tool", "proposal", "assistant", "done"]
    done = events[-1]
    assert done["text"] == "Added a 4 m wall."
    assert [op["object"]["id"] for op in done["ops"]] == ["w1"]
    # The model was told about the scene it is working on.
    assert "Ground" in llm.seen[0][0]["content"]


def test_rejected_proposal_is_reported_to_the_model_and_can_be_repaired(
    client: TestClient, verifier_url: str
) -> None:
    llm = ScriptedLLM(
        propose("c1", wall("bad", 0, 0)),  # zero-length wall: verifier rejects
        propose("c2", wall("good", 3, 0)),
        LLMResponse(text="Fixed."),
    )
    use(verifier_url, llm)
    events = sse(run(client).text)
    done = events[-1]
    assert [op["object"]["id"] for op in done["ops"]] == ["good"]  # the bad op never staged
    assert [e["ok"] for e in events if e["type"] == "tool"] == [False, True]
    feedback = llm.seen[1][-1]["content"][0]
    assert feedback["is_error"] is True
    assert "zero-length-wall" in feedback["content"]


def test_later_ops_build_on_earlier_accepted_ones(client: TestClient, verifier_url: str) -> None:
    door = {
        "op": "add",
        "object": {
            "id": "d1", "levelId": "L0", "type": "opening", "kind": "door",
            "wallId": "w1", "offset": 1, "width": 0.9, "height": 2.1, "sill": 0,
        },
    }  # fmt: skip
    llm = ScriptedLLM(propose("c1", wall("w1", 4, 0)), propose("c2", door), LLMResponse(text="ok"))
    use(verifier_url, llm)
    done = sse(run(client).text)[-1]
    assert [op["object"]["id"] for op in done["ops"]] == ["w1", "d1"]


def test_read_tools_see_the_working_scene(client: TestClient, verifier_url: str) -> None:
    region = LLMResponse(
        tool_calls=[
            ToolCall("r1", "read_region", {"min": {"x": -1, "y": -1}, "max": {"x": 5, "y": 5}}),
            ToolCall("r2", "topology", {"level_id": "L0"}),
        ]
    )
    llm = ScriptedLLM(propose("c1", wall("w1", 4, 0)), region, LLMResponse(text="done"))
    use(verifier_url, llm)
    run(client)
    results = llm.seen[2][-1]["content"]
    assert json.loads(results[0]["content"])[0]["id"] == "w1"
    assert json.loads(results[1]["content"])["deadEnds"] == [0, 1]


def test_step_limit_stops_a_looping_model(client: TestClient, verifier_url: str) -> None:
    llm = ScriptedLLM(*[propose(f"c{i}", wall(f"w{i}", 0, 0)) for i in range(10)])
    use(verifier_url, llm, max_steps=3)
    events = sse(run(client).text)
    assert events[-1]["type"] == "done"
    assert len(llm.seen) == 3


def test_unknown_tool_is_an_error_result(client: TestClient, verifier_url: str) -> None:
    llm = ScriptedLLM(
        LLMResponse(tool_calls=[ToolCall("x", "delete_everything", {})]), LLMResponse(text="ok")
    )
    use(verifier_url, llm)
    run(client)
    assert llm.seen[1][-1]["content"][0]["is_error"] is True


def test_schema_mismatch_is_refused(client: TestClient) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"ok": True, "schemaVersion": SCHEMA_VERSION + 1})

    stale = VerifierClient(
        "http://x", httpx.AsyncClient(base_url="http://x", transport=httpx.MockTransport(handler))
    )
    app.dependency_overrides[get_agent_deps] = lambda: AgentDeps(
        llm=ScriptedLLM(), verifier=stale, max_steps=3
    )
    res = run(client)
    assert res.status_code == 409
    assert "schema mismatch" in res.json()["detail"]


def test_unreachable_verifier_is_503(client: TestClient) -> None:
    use("http://127.0.0.1:9", ScriptedLLM())
    assert run(client).status_code == 503


def test_missing_api_key_is_503(client: TestClient) -> None:
    res = run(client)
    assert res.status_code == 503
    assert "ANTHROPIC_API_KEY" in res.json()["detail"]


def test_invalid_scene_is_rejected_by_the_generated_models(
    client: TestClient, verifier_url: str
) -> None:
    use(verifier_url, ScriptedLLM())
    res = client.post("/agent/run", json={"scene": {"schemaVersion": 1}, "prompt": "x"})
    assert res.status_code == 422
