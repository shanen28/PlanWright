"""Async client for the Node verifier sidecar, the single authority on scene validity."""

from typing import Any

import httpx


class VerifierError(RuntimeError):
    pass


class VerifierClient:
    def __init__(self, base_url: str, client: httpx.AsyncClient | None = None) -> None:
        self._client = client or httpx.AsyncClient(base_url=base_url, timeout=30.0)

    async def _post(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
        try:
            res = await self._client.post(path, json=body)
        except httpx.HTTPError as e:
            raise VerifierError(f"verifier unreachable: {e}") from e
        if res.status_code != 200:
            raise VerifierError(f"verifier {path} returned {res.status_code}: {res.text[:300]}")
        data: dict[str, Any] = res.json()
        return data

    async def health(self) -> dict[str, Any]:
        try:
            res = await self._client.get("/health")
        except httpx.HTTPError as e:
            raise VerifierError(f"verifier unreachable: {e}") from e
        data: dict[str, Any] = res.json()
        return data

    async def dry_run(self, scene: dict[str, Any], ops: list[Any]) -> dict[str, Any]:
        return await self._post("/dry-run", {"scene": scene, "ops": ops})

    async def window(
        self, scene: dict[str, Any], lo: dict[str, float], hi: dict[str, float], level_id: str | None
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"scene": scene, "min": lo, "max": hi}
        if level_id:
            body["levelId"] = level_id
        return await self._post("/window", body)

    async def topology(self, scene: dict[str, Any], level_id: str) -> dict[str, Any]:
        return await self._post("/topology", {"scene": scene, "levelId": level_id})

    async def aclose(self) -> None:
        await self._client.aclose()
