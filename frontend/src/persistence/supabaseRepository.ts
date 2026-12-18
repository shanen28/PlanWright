import type { SupabaseClient } from "@supabase/supabase-js";
import { SCHEMA_VERSION, type Scene } from "@planwright/shared";
import type {
  ProjectMeta, ProjectRecord, ProjectRepository, ShareEntry, Underlay, VersionMeta,
} from "./types";

interface ProjectRow {
  id: string; owner_id: string; name: string; scene: unknown; underlays: Underlay[]; updated_at: string;
}

function fail(what: string, error: { message: string } | null): asserts error is null {
  if (error) throw new Error(`${what}: ${error.message}`);
}

/** Projects stored in Supabase Postgres; access control is enforced by the row-level-security policies. */
export class SupabaseRepository implements ProjectRepository {
  readonly kind = "supabase" as const;
  constructor(
    private readonly db: SupabaseClient,
    private readonly userId: string,
    private readonly email: string,
  ) {}

  /** Roles the signed-in user holds through shares, by project id. */
  private async myRoles(): Promise<Map<string, ShareEntry["role"]>> {
    const { data, error } = await this.db.from("project_shares").select("project_id,role").ilike("email", this.email);
    fail("load shares", error);
    return new Map((data as { project_id: string; role: ShareEntry["role"] }[]).map((r) => [r.project_id, r.role]));
  }

  private meta(r: Pick<ProjectRow, "id" | "name" | "updated_at" | "owner_id">, role?: ShareEntry["role"]): ProjectMeta {
    return {
      id: r.id, name: r.name, updatedAt: r.updated_at,
      ...(r.owner_id !== this.userId && role ? { sharedRole: role } : {}),
    };
  }

  async list() {
    const { data, error } = await this.db.from("projects").select("id,name,updated_at,owner_id").order("updated_at", { ascending: false });
    fail("list projects", error);
    const roles = await this.myRoles();
    return (data as ProjectRow[]).map((r) => this.meta(r, roles.get(r.id)));
  }

  async get(id: string): Promise<ProjectRecord | null> {
    const { data, error } = await this.db.from("projects").select("*").eq("id", id).maybeSingle();
    fail("load project", error);
    const r = data as ProjectRow | null;
    return r ? { meta: this.meta(r, (await this.myRoles()).get(r.id)), scene: r.scene, underlays: r.underlays ?? [] } : null;
  }

  async create(name: string, scene: Scene, underlays: Underlay[] = []) {
    const { data, error } = await this.db.from("projects")
      .insert({ name: name.trim() || "Untitled", scene, underlays, schema_version: SCHEMA_VERSION })
      .select("id,name,updated_at,owner_id").single();
    fail("create project", error);
    return this.meta(data as ProjectRow);
  }

  async save(id: string, patch: { scene?: Scene; underlays?: Underlay[]; name?: string }) {
    const row: Record<string, unknown> = {};
    if (patch.scene) { row.scene = patch.scene; row.schema_version = SCHEMA_VERSION; }
    if (patch.underlays) row.underlays = patch.underlays;
    if (patch.name?.trim()) row.name = patch.name.trim();
    const { data, error } = await this.db.from("projects").update(row).eq("id", id).select("id,name,updated_at,owner_id").single();
    fail("save project", error);
    return this.meta(data as ProjectRow);
  }

  async remove(id: string) {
    const { error } = await this.db.from("projects").delete().eq("id", id);
    fail("delete project", error);
  }

  async listVersions(id: string): Promise<VersionMeta[]> {
    const { data, error } = await this.db.from("project_versions").select("id,label,created_at").eq("project_id", id).order("created_at", { ascending: false }).limit(50);
    fail("list versions", error);
    return (data as { id: string; label: string; created_at: string }[]).map((v) => ({ id: v.id, label: v.label, createdAt: v.created_at }));
  }

  async saveVersion(id: string, label: string, scene: Scene): Promise<VersionMeta> {
    const { data, error } = await this.db.from("project_versions").insert({ project_id: id, label, scene }).select("id,label,created_at").single();
    fail("save version", error);
    const v = data as { id: string; label: string; created_at: string };
    return { id: v.id, label: v.label, createdAt: v.created_at };
  }

  async getVersion(projectId: string, versionId: string) {
    const { data, error } = await this.db.from("project_versions").select("scene").eq("project_id", projectId).eq("id", versionId).maybeSingle();
    fail("load version", error);
    return (data as { scene: unknown } | null)?.scene ?? null;
  }

  async listShares(id: string): Promise<ShareEntry[]> {
    const { data, error } = await this.db.from("project_shares").select("email,role").eq("project_id", id);
    fail("list shares", error);
    return data as ShareEntry[];
  }

  async share(id: string, email: string, role: ShareEntry["role"]) {
    const { error } = await this.db.from("project_shares").upsert({ project_id: id, email: email.trim().toLowerCase(), role });
    fail("share project", error);
  }

  async unshare(id: string, email: string) {
    const { error } = await this.db.from("project_shares").delete().eq("project_id", id).eq("email", email.trim().toLowerCase());
    fail("remove share", error);
  }
}
