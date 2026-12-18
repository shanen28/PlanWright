import type { Scene } from "@planwright/shared";

export type AgentEvent =
  | { type: "assistant"; text: string }
  | { type: "tool"; name: string; ok: boolean }
  | { type: "proposal"; ops: unknown[]; summary: string }
  | { type: "done"; ops: unknown[]; text: string }
  | { type: "error"; message: string };

/**
 * Incremental server-sent-events parser. `push` takes arbitrary chunks (events may be split across
 * them) and returns the complete `data:` payloads seen so far.
 */
export class SseParser {
  private buf = "";

  push(chunk: string): string[] {
    this.buf += chunk;
    const out: string[] = [];
    // Events are separated by a blank line; accept \n and \r\n.
    let m: RegExpExecArray | null;
    while ((m = /\r?\n\r?\n/.exec(this.buf))) {
      const raw = this.buf.slice(0, m.index);
      this.buf = this.buf.slice(m.index + m[0].length);
      const data = raw
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).replace(/^ /, ""))
        .join("\n");
      if (data) out.push(data);
    }
    return out;
  }
}

export interface StreamOptions {
  apiUrl: string;
  scene: Scene;
  prompt: string;
  levelId: string;
  signal?: AbortSignal;
  onEvent: (e: AgentEvent) => void;
}

/** Runs the backend agent and reports each event as it arrives. Resolves when the stream ends. */
export async function streamAgent(o: StreamOptions): Promise<void> {
  const res = await fetch(`${o.apiUrl}/agent/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scene: o.scene, prompt: o.prompt, level_id: o.levelId }),
    ...(o.signal ? { signal: o.signal } : {}),
  });
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = ((await res.json()) as { detail?: string }).detail ?? detail; } catch { /* keep status text */ }
    throw new Error(`${res.status}: ${detail}`);
  }
  if (!res.body) throw new Error("no response body");

  const parser = new SseParser();
  const decoder = new TextDecoder();
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const data of parser.push(decoder.decode(value, { stream: true }))) {
      o.onEvent(JSON.parse(data) as AgentEvent);
    }
  }
}

export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://localhost:8000";
