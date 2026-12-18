"""Agent tools. The model can only change a scene through `propose_ops`, which dry-runs every
change against the verifier first, so an invalid edit never reaches the user."""

import json
from typing import Any

from app.verifier_client import VerifierClient

POINT = {
    "type": "object",
    "properties": {"x": {"type": "number"}, "y": {"type": "number"}},
    "required": ["x", "y"],
}

TOOL_DEFS: list[dict[str, Any]] = [
    {
        "name": "propose_ops",
        "description": (
            "Apply edit operations to the drawing. Operations are verified first; if any problem "
            "is found nothing is applied and the problems are returned so you can fix them and "
            "call again. Ops: {op:'add',object}, {op:'update',id,patch}, {op:'remove',id}, "
            "{op:'add_level',level}, {op:'update_level',id,patch}, {op:'remove_level',id}."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "ops": {"type": "array", "items": {"type": "object"}},
                "summary": {"type": "string", "description": "One line describing this change."},
            },
            "required": ["ops", "summary"],
        },
    },
    {
        "name": "read_region",
        "description": "List the objects touching a plan-view rectangle (metres), optionally on one level.",
        "input_schema": {
            "type": "object",
            "properties": {"min": POINT, "max": POINT, "level_id": {"type": "string"}},
            "required": ["min", "max"],
        },
    },
    {
        "name": "topology",
        "description": "Wall connectivity of a level: dead ends and closed wall loops (enclosed rooms).",
        "input_schema": {
            "type": "object",
            "properties": {"level_id": {"type": "string"}},
            "required": ["level_id"],
        },
    },
]


class AgentTools:
    """Holds the working scene and the ops accepted so far for one agent run."""

    def __init__(self, verifier: VerifierClient, scene: dict[str, Any]) -> None:
        self.verifier = verifier
        self.scene = scene
        self.staged_ops: list[dict[str, Any]] = []
        self.summaries: list[str] = []

    async def run(self, name: str, args: dict[str, Any]) -> tuple[str, bool]:
        """Returns (result text for the model, whether it is an error)."""
        try:
            if name == "propose_ops":
                return await self._propose(args)
            if name == "read_region":
                r = await self.verifier.window(
                    self.scene, args["min"], args["max"], args.get("level_id")
                )
                return json.dumps(r["objects"]), False
            if name == "topology":
                t = await self.verifier.topology(self.scene, args["level_id"])
                return json.dumps({k: t[k] for k in ("deadEnds", "components", "closedLoops")}), False
        except KeyError as e:
            return f"missing argument {e}", True
        return f"unknown tool {name}", True

    async def _propose(self, args: dict[str, Any]) -> tuple[str, bool]:
        ops = args.get("ops")
        if not isinstance(ops, list) or not ops:
            return "ops must be a non-empty array", True
        r = await self.verifier.dry_run(self.scene, ops)
        if r["ok"]:
            self.scene = r["scene"]
            self.staged_ops.extend(ops)
            self.summaries.append(str(args.get("summary", "")))
            return json.dumps({"accepted": True, "applied": len(ops)}), False
        return json.dumps(
            {"accepted": False, "op_errors": r["opErrors"], "new_issues": r["newIssues"]}
        ), True
