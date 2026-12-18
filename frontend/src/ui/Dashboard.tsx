import { useEffect, useState } from "react";
import { useAuthStore } from "../store/authStore";
import { useProjectStore } from "../store/projectStore";
import { UnsupportedError, type ShareEntry } from "../persistence/types";

const page: React.CSSProperties = {
  position: "absolute", inset: 0, zIndex: 10, background: "#f6f7f9", color: "#111", overflowY: "auto",
  padding: "24px max(16px, 5vw)", fontSize: 14,
};
const card: React.CSSProperties = { background: "#fff", borderRadius: 8, boxShadow: "0 1px 3px #0002", padding: 12, display: "flex", flexDirection: "column", gap: 8 };

function SignIn() {
  const { signIn, signUp, error } = useAuthStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  return (
    <form style={{ ...card, maxWidth: 360 }} onSubmit={(e) => { e.preventDefault(); void signIn(email, password); }}>
      <b>Sign in to sync and share projects</b>
      <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      <input type="password" required minLength={6} placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      <div style={{ display: "flex", gap: 6 }}>
        <button type="submit">Sign in</button>
        <button type="button" onClick={() => void signUp(email, password)} disabled={!email || password.length < 6}>Create account</button>
      </div>
      {error && <div role="alert" style={{ color: "#a00" }}>{error}</div>}
      <small>Until you sign in, projects are stored in this browser only.</small>
    </form>
  );
}

function ShareDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const repo = useProjectStore((s) => s.repo);
  const [shares, setShares] = useState<ShareEntry[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareEntry["role"]>("viewer");
  const [err, setErr] = useState<string | null>(null);
  const reload = () => repo.listShares(id).then(setShares).catch((e: unknown) => setErr(String(e)));
  useEffect(() => { void reload(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn: () => Promise<void>) => {
    setErr(null);
    try { await fn(); await reload(); } catch (e) { setErr(e instanceof UnsupportedError ? e.message : e instanceof Error ? e.message : String(e)); }
  };
  return (
    <div style={{ ...card, border: "1px solid #4f8cff" }} role="dialog" aria-label="Share project">
      <b>Share</b>
      {shares.map((s) => (
        <div key={s.email} style={{ display: "flex", justifyContent: "space-between" }}>
          <span>{s.email} <small>({s.role})</small></span>
          <button onClick={() => void run(() => repo.unshare(id, s.email))}>Remove</button>
        </div>
      ))}
      <div style={{ display: "flex", gap: 4 }}>
        <input style={{ flex: 1 }} type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <select value={role} onChange={(e) => setRole(e.target.value as ShareEntry["role"])}>
          <option value="viewer">Can view</option><option value="editor">Can edit</option>
        </select>
        <button disabled={!email} onClick={() => void run(async () => { await repo.share(id, email, role); setEmail(""); })}>Add</button>
      </div>
      {err && <div role="alert" style={{ color: "#a00" }}>{err}</div>}
      <button onClick={onClose}>Done</button>
    </div>
  );
}

/** Project list; shown whenever no project is open. */
export function Dashboard() {
  const { projects, repo, error, refresh, create, open, remove } = useProjectStore();
  const { configured, user, signOut } = useAuthStore();
  const [name, setName] = useState("");
  const [sharing, setSharing] = useState<string | null>(null);
  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <div style={page}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 24 }}>Planwright</h1>
        {user && <span>{user.email} <button onClick={() => void signOut()}>Sign out</button></span>}
      </div>

      {configured && !user && <div style={{ marginBottom: 16 }}><SignIn /></div>}
      {error && <div role="alert" style={{ color: "#a00", marginBottom: 12 }}>{error}</div>}

      <form style={{ display: "flex", gap: 6, marginBottom: 16 }} onSubmit={(e) => { e.preventDefault(); void create(name || "Untitled"); setName(""); }}>
        <input placeholder="New project name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        <button type="submit">New project</button>
      </form>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
        {projects.length === 0 && <div style={{ opacity: 0.6 }}>No projects yet. Create one to start drawing.</div>}
        {projects.map((p) => (
          <div key={p.id} style={card}>
            <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</b>
            <small>
              Updated {new Date(p.updatedAt).toLocaleString()}
              {p.sharedRole && ` · shared with you (${p.sharedRole === "editor" ? "can edit" : "view only"})`}
            </small>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              <button onClick={() => void open(p.id)}>Open</button>
              {repo.kind === "supabase" && !p.sharedRole && <button onClick={() => setSharing(sharing === p.id ? null : p.id)}>Share</button>}
              {!p.sharedRole && (
                <button onClick={() => { if (window.confirm(`Delete "${p.name}"? This cannot be undone.`)) void remove(p.id); }}>Delete</button>
              )}
            </div>
            {sharing === p.id && <ShareDialog id={p.id} onClose={() => setSharing(null)} />}
          </div>
        ))}
      </div>
    </div>
  );
}
