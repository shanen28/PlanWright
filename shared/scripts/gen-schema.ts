import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { zodToJsonSchema } from "zod-to-json-schema";
import { Op, Scene } from "../index";

/** Writes the JSON Schemas that the backend's Pydantic models are generated from. */
const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../generated");
mkdirSync(out, { recursive: true });

const write = (name: string, schema: unknown) =>
  writeFileSync(resolve(out, name), JSON.stringify(schema, null, 2) + "\n");

write("scene.schema.json", zodToJsonSchema(Scene, { name: "Scene", $refStrategy: "none" }));
write("op.schema.json", zodToJsonSchema(Op, { name: "Op", $refStrategy: "none" }));
console.log("wrote", out);
