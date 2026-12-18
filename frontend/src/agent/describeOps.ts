import type { Op } from "@planwright/shared";

/** One human-readable line per op, for the accept/reject diff. */
export function describeOp(op: Op): string {
  switch (op.op) {
    case "add": {
      const o = op.object;
      const extra = o.type === "opening" ? ` (${o.kind} on ${o.wallId})` : o.type === "furniture" ? ` (${o.catalogId})` : "";
      return `+ add ${o.type} ${o.id}${extra}`;
    }
    case "update": return `~ update ${op.id}: ${Object.keys(op.patch).join(", ") || "nothing"}`;
    case "remove": return `− remove ${op.id}`;
    case "add_level": return `+ add level ${op.level.name} at ${op.level.elevation} m`;
    case "update_level": return `~ update level ${op.id}: ${Object.keys(op.patch).join(", ")}`;
    case "remove_level": return `− remove level ${op.id} and everything on it`;
  }
}
