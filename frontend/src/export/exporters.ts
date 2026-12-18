import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { OBJExporter } from "three/examples/jsm/exporters/OBJExporter.js";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { exportDxf, type Scene } from "@planwright/shared";
import { buildExportScene, disposeExportScene } from "./buildExportScene";

export type ExportFormat = "glb" | "obj" | "stl" | "dxf";

export const MIME: Record<ExportFormat, string> = {
  glb: "model/gltf-binary",
  obj: "text/plain",
  stl: "model/stl",
  dxf: "image/vnd.dxf",
};

/** True when the scene has anything the exporters can turn into geometry. */
export function hasExportableGeometry(scene: Scene): boolean {
  return Object.values(scene.objects).some((o) => o.type !== "room" && o.type !== "opening");
}

export async function exportScene(scene: Scene, format: ExportFormat): Promise<Blob> {
  if (format === "dxf") return new Blob([exportDxf(scene)], { type: MIME.dxf });
  const root = buildExportScene(scene);
  try {
    switch (format) {
      case "glb": {
        const buf = await new GLTFExporter().parseAsync(root, { binary: true });
        return new Blob([buf as ArrayBuffer], { type: MIME.glb });
      }
      case "obj":
        return new Blob([new OBJExporter().parse(root)], { type: MIME.obj });
      case "stl": {
        const view = new STLExporter().parse(root, { binary: true }) as DataView;
        return new Blob([view.buffer as ArrayBuffer], { type: MIME.stl });
      }
    }
  } finally {
    disposeExportScene(root);
  }
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportAndDownload(scene: Scene, format: ExportFormat, name = "planwright"): Promise<void> {
  download(await exportScene(scene, format), `${name}.${format}`);
}
