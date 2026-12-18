import { MAX_FILE_BYTES, MAX_UNDERLAY_PX } from "./calibrate";

export interface LoadedImage {
  name: string;
  /** JPEG data URL, downscaled so that projects stay small enough to store. */
  src: string;
  /** width / height */
  aspect: number;
}

function toDataUrl(source: CanvasImageSource, w: number, h: number): string {
  const k = Math.min(1, MAX_UNDERLAY_PX / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.fillStyle = "#fff"; // JPEG has no alpha; scans and PDFs are drawn on white
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Reads a PNG/JPEG/WebP image or the first page of a PDF into a downscaled image. Browser only. */
export async function readUnderlayFile(file: File): Promise<LoadedImage> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`File is too large (${(file.size / 1048576).toFixed(1)} MB; the limit is 25 MB)`);

  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    const pdfjs = await import("pdfjs-dist");
    const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: MAX_UNDERLAY_PX / Math.max(base.width, base.height) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    return { name: file.name, src: toDataUrl(canvas, canvas.width, canvas.height), aspect: canvas.width / canvas.height };
  }

  if (!file.type.startsWith("image/")) throw new Error("Choose a PNG, JPEG or WebP image, or a PDF");
  const bmp = await createImageBitmap(file);
  try {
    return { name: file.name, src: toDataUrl(bmp, bmp.width, bmp.height), aspect: bmp.width / bmp.height };
  } finally {
    bmp.close();
  }
}
