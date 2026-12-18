"""LLM boundary: the agent talks to this protocol, so tests use a scripted fake."""

from dataclasses import dataclass, field
from typing import Any, Protocol, cast


@dataclass
class ToolCall:
    id: str
    name: str
    input: dict[str, Any]


@dataclass
class LLMResponse:
    text: str = ""
    tool_calls: list[ToolCall] = field(default_factory=list)


class LLM(Protocol):
    async def complete(
        self, system: str, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> LLMResponse: ...


class AnthropicLLM:
    def __init__(self, api_key: str, model: str) -> None:
        from anthropic import AsyncAnthropic

        self._client = AsyncAnthropic(api_key=api_key)
        self._model = model

    async def complete(
        self, system: str, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> LLMResponse:
        res = await self._client.messages.create(
            model=self._model,
            max_tokens=4096,
            system=system,
            messages=cast(Any, messages),  # plain dicts in the API's wire format
            tools=cast(Any, tools),
        )
        out = LLMResponse()
        for block in res.content:
            if block.type == "text":
                out.text += block.text
            elif block.type == "tool_use":
                inp = block.input if isinstance(block.input, dict) else {}
                out.tool_calls.append(ToolCall(id=block.id, name=block.name, input=inp))
        return out
