import { useEffect, useRef, useState } from "react";
import type { Op } from "@planwright/shared";
import { describeOp } from "../agent/describeOps";
import { useChatStore } from "../store/chatStore";

const box: React.CSSProperties = {
  position: "absolute", zIndex: 1, left: 8, bottom: 8, width: 340, maxHeight: "55%", display: "flex",
  flexDirection: "column", background: "#fffe", borderRadius: 8, boxShadow: "0 1px 4px #0003", fontSize: 13,
};

function Diff({ ops }: { ops: Op[] }) {
  return (
    <ul style={{ margin: "4px 0", paddingLeft: 16, maxHeight: 120, overflowY: "auto", fontFamily: "monospace", fontSize: 12 }}>
      {ops.map((o, i) => <li key={i} style={{ listStyle: "none", marginLeft: -16 }}>{describeOp(o)}</li>)}
    </ul>
  );
}

export function ChatPanel() {
  const { open, busy, messages, proposal, setOpen, send, cancel, accept, reject, clear } = useChatStore();
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Block body on purpose: an effect must return nothing or a cleanup function, never scrollIntoView's result.
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages, proposal]);

  if (!open) {
    return <button style={{ position: "absolute", zIndex: 1, left: 8, bottom: 8 }} onClick={() => setOpen(true)}>Assistant</button>;
  }

  const submit = () => {
    if (!text.trim()) return;
    void send(text);
    setText("");
  };

  return (
    <div style={box} role="region" aria-label="Assistant">
      <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 8px", borderBottom: "1px solid #0002" }}>
        <b>Assistant</b>
        <span>
          <button onClick={clear} disabled={busy || messages.length === 0}>Clear</button>{" "}
          <button onClick={() => setOpen(false)} aria-label="Close assistant">✕</button>
        </span>
      </div>
      <div style={{ overflowY: "auto", padding: 8, display: "flex", flexDirection: "column", gap: 6 }}>
        {messages.length === 0 && <div style={{ opacity: 0.6 }}>Describe what to draw, e.g. “a 5 × 4 m room with a door on the south wall”.</div>}
        {messages.map((m, i) => (
          <div key={i} style={{
            alignSelf: m.role === "user" ? "flex-end" : "flex-start",
            background: m.role === "user" ? "#dbe8ff" : m.role === "status" ? "transparent" : "#f1f1f1",
            color: m.role === "status" ? "#666" : undefined, fontSize: m.role === "status" ? 11 : 13,
            padding: m.role === "status" ? "0 4px" : "4px 8px", borderRadius: 6, maxWidth: "90%",
          }}>{m.text}</div>
        ))}
        {proposal && (
          <div style={{ border: "1px solid #30a46c", borderRadius: 6, padding: 6 }}>
            <b>Proposed changes</b> <small>(shown in green)</small>
            <Diff ops={proposal.ops} />
            <button onClick={accept}>Accept</button> <button onClick={reject}>Reject</button>
          </div>
        )}
        <div ref={end} />
      </div>
      <div style={{ display: "flex", gap: 4, padding: 6, borderTop: "1px solid #0002" }}>
        <input
          style={{ flex: 1 }} value={text} placeholder="Ask the assistant…" disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
        />
        {busy ? <button onClick={cancel}>Stop</button> : <button onClick={submit} disabled={!text.trim()}>Send</button>}
      </div>
    </div>
  );
}
