import json
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from app.agent.graph import run_agent
from app.agent.llm import LLM, AnthropicLLM
from app.agent.tools import AgentTools
from app.models.scene import Scene
from app.settings import Settings, get_settings
from app.verifier_client import VerifierClient, VerifierError

# Must match SCHEMA_VERSION in shared/types/scene.ts; checked against the verifier's /health.
SCHEMA_VERSION = 2

app = FastAPI(title="Planwright API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


@dataclass
class AgentDeps:
    llm: LLM
    verifier: VerifierClient
    max_steps: int


def get_agent_deps(settings: Annotated[Settings, Depends(get_settings)]) -> AgentDeps:
    if not settings.anthropic_api_key:
        raise HTTPException(503, "ANTHROPIC_API_KEY is not configured")
    return AgentDeps(
        llm=AnthropicLLM(settings.anthropic_api_key, settings.agent_model),
        verifier=VerifierClient(settings.verifier_url),
        max_steps=settings.agent_max_steps,
    )


class RunRequest(BaseModel):
    scene: Scene
    prompt: str
    level_id: str | None = None


@app.get("/health")
def health() -> dict[str, object]:
    return {"ok": True, "schemaVersion": SCHEMA_VERSION}


@app.post("/agent/run")
async def agent_run(
    req: RunRequest, deps: Annotated[AgentDeps, Depends(get_agent_deps)]
) -> EventSourceResponse:
    """Streams agent events (assistant, tool, proposal, done) as server-sent events.

    Nothing is saved: the client receives the accepted ops and decides whether to apply them."""
    try:
        sidecar = await deps.verifier.health()
    except VerifierError as e:
        raise HTTPException(503, str(e)) from e
    if sidecar.get("schemaVersion") != SCHEMA_VERSION:
        raise HTTPException(
            409,
            f"schema mismatch: backend v{SCHEMA_VERSION}, verifier v{sidecar.get('schemaVersion')}",
        )

    scene = json.loads(req.scene.model_dump_json(exclude_none=True))
    tools = AgentTools(deps.verifier, scene)

    async def events() -> AsyncIterator[dict[str, Any]]:
        try:
            async for ev in run_agent(deps.llm, tools, req.prompt, req.level_id, deps.max_steps):
                yield {"event": ev["type"], "data": json.dumps(ev)}
        except Exception as e:  # noqa: BLE001  # surface failures to the client instead of dropping the stream
            yield {"event": "error", "data": json.dumps({"type": "error", "message": str(e)})}

    return EventSourceResponse(events())
