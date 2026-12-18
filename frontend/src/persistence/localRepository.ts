import { SCHEMA_VERSION, type Scene } from "@planwright/shared";
import {
  UnsupportedError, type ProjectMeta, type ProjectRecord, type ProjectRepository, type ShareEntry,
  type Underlay, type VersionMeta,
} from "./types";

const INDEX = "planwright:projects";
const projectKey = (id: string) => `planwright:project:${id}`;
const versionsKey = (id: string) => `planwright:versions:${id}`;
const MAX_VERSIONS = 20;

const uid = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);

interface Stored { meta: ProjectMeta; scene: unknown; underlays: Underlay[] }
interface StoredVersion { id: string; label: string; createdAt: string; scene: unknown }

/** Browser-local storage: the zero-setup mode, and the fallback when Supabase is not configured. */
export class LocalRepository implements ProjectRepository {
  readonly kind = "local" as const;
  constructor(private readonly injected?: Pick<Storage, "getItem" | "setItem" | "removeItem">) {}

  /** Resolved lazily so importing this module never touches `localStorage` (absent in tests/SSR). */
  private get store(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
    return this.injected ?? localStorage;
  }

  private read<T>(key: string): T | null {
    const raw = this.store.getItem(key);
    if (!raw) return null;
    try { return JSON.parse(raw) as T; } catch { return null; } // a corrupt entry reads as missing
  }
  private write(key: string, v: unknown) {
    try {
      this.store.setItem(key, JSON.stringify(v));
    } catch (e) {
      throw new Error(`Could not save locally (storage full?): ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  private index(): ProjectMeta[] { return this.read<ProjectMeta[]>(INDEX) ?? []; }

  async list() {
    return this.index().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<ProjectRecord | null> {
    const s = this.read<Stored>(projectKey(id));
    return s ? { meta: s.meta, scene: s.scene, underlays: s.underlays ?? [] } : null;
  }

  async create(name: string, scene: Scene, underlays: Underlay[] = []) {
    const meta: ProjectMeta = { id: uid(), name: name.trim() || "Untitled", updatedAt: new Date().toISOString() };
    this.write(projectKey(meta.id), { meta, scene, underlays } satisfies Stored);
    this.write(INDEX, [...this.index(), meta]);
    return meta;
  }

  async save(id: string, patch: { scene?: Scene; underlays?: Underlay[]; name?: string }) {
    const cur = this.read<Stored>(projectKey(id));
    if (!cur) throw new Error("Project not found");
    const meta: ProjectMeta = { ...cur.meta, name: patch.name?.trim() || cur.meta.name, updatedAt: new Date().toISOString() };
    this.write(projectKey(id), { meta, scene: patch.scene ?? cur.scene, underlays: patch.underlays ?? cur.underlays } satisfies Stored);
    this.write(INDEX, this.index().map((m) => (m.id === id ? meta : m)));
    return meta;
  }

  async remove(id: string) {
    this.store.removeItem(projectKey(id));
    this.store.removeItem(versionsKey(id));
    this.write(INDEX, this.index().filter((m) => m.id !== id));
  }

  async listVersions(id: string): Promise<VersionMeta[]> {
    return (this.read<StoredVersion[]>(versionsKey(id)) ?? []).map(({ id: vid, label, createdAt }) => ({ id: vid, label, createdAt })).reverse();
  }

  async saveVersion(id: string, label: string, scene: Scene): Promise<VersionMeta> {
    const v: StoredVersion = { id: uid(), label, createdAt: new Date().toISOString(), scene };
    // Keep only the newest versions: localStorage is small.
    this.write(versionsKey(id), [...(this.read<StoredVersion[]>(versionsKey(id)) ?? []), v].slice(-MAX_VERSIONS));
    return { id: v.id, label, createdAt: v.createdAt };
  }

  async getVersion(projectId: string, versionId: string) {
    return this.read<StoredVersion[]>(versionsKey(projectId))?.find((v) => v.id === versionId)?.scene ?? null;
  }

  async listShares(): Promise<ShareEntry[]> { return []; }
  async share(): Promise<void> { throw new UnsupportedError("Sharing needs an account (Supabase)."); }
  async unshare(): Promise<void> { throw new UnsupportedError("Sharing needs an account (Supabase)."); }
}

export { SCHEMA_VERSION };
