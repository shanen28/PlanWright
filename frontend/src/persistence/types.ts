import type { Scene } from "@planwright/shared";

/** A scanned plan or image traced over, placed in scene coordinates (metres). */
export interface Underlay {
  id: string;
  name: string;
  levelId: string;
  /** PNG/JPEG data URL (or a signed storage URL when the project is stored remotely). */
  src: string;
  /** Real-world width of the image in metres; height follows the image aspect ratio. */
  widthM: number;
  aspect: number;
  /** Position of the image's bottom-left corner on the plan, metres. */
  x: number;
  y: number;
  rotationDeg: number;
  opacity: number;
}

export interface ProjectMeta {
  id: string;
  name: string;
  updatedAt: string; // ISO
  /** Set when the project belongs to someone else. */
  sharedRole?: "viewer" | "editor";
}

export interface ProjectRecord {
  meta: ProjectMeta;
  /** Raw stored document; run through migrateScene before use. */
  scene: unknown;
  underlays: Underlay[];
}

export interface VersionMeta {
  id: string;
  label: string;
  createdAt: string;
}

export interface ShareEntry {
  email: string;
  role: "viewer" | "editor";
}

/** Everything the app needs from storage; one implementation per backend. */
export interface ProjectRepository {
  readonly kind: "local" | "supabase";
  list(): Promise<ProjectMeta[]>;
  get(id: string): Promise<ProjectRecord | null>;
  create(name: string, scene: Scene, underlays?: Underlay[]): Promise<ProjectMeta>;
  save(id: string, patch: { scene?: Scene; underlays?: Underlay[]; name?: string }): Promise<ProjectMeta>;
  remove(id: string): Promise<void>;
  listVersions(id: string): Promise<VersionMeta[]>;
  saveVersion(id: string, label: string, scene: Scene): Promise<VersionMeta>;
  getVersion(projectId: string, versionId: string): Promise<unknown | null>;
  listShares(id: string): Promise<ShareEntry[]>;
  share(id: string, email: string, role: ShareEntry["role"]): Promise<void>;
  unshare(id: string, email: string): Promise<void>;
}

export class UnsupportedError extends Error {}
