"use client";

import jsQR from "jsqr";
import { isSheetCode, layoutSheet, QR_PREFIX, type SheetCriterion } from "./layout";
import { flatten, locatePage, project, readMarks, toGray, type Gray, type RowReading } from "./reader";

/** Longest side pages are read at: about 190 dpi for A4, plenty for 13-point boxes. */
const READ_SIZE = 2200;
/** Pixels per point of the straightened picture we show and keep. */
const KEEP_SCALE = 1.5;

export type ScannedPage = {
  name: string;
  code: string | null;
  /** Null when the marks couldn't be read; the admin types them from the picture. */
  rows: RowReading[] | null;
  /** JPEG data URL, straightened when the page could be lined up. */
  image: string;
  straight: boolean;
};

/** Yields the pages of the chosen files one by one: photos as they are, every page of a PDF. `size` is the longest side in pixels. */
export async function* pagesOf(files: File[], size = READ_SIZE): AsyncGenerator<{ name: string; canvas: HTMLCanvasElement } | { name: string; error: string }> {
  for (const file of files) {
    try {
      if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
        const doc = await task.promise;
        try {
          for (let n = 1; n <= doc.numPages; n++) {
            const page = await doc.getPage(n);
            const base = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: size / Math.max(base.width, base.height) });
            const canvas = blank(viewport.width, viewport.height);
            await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
            page.cleanup();
            yield { name: doc.numPages > 1 ? `${file.name}, page ${n}` : file.name, canvas };
          }
        } finally {
          await task.destroy();
        }
      } else {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        const k = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
        const canvas = blank(bitmap.width * k, bitmap.height * k);
        const ctx = canvas.getContext("2d")!;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        yield { name: file.name, canvas };
      }
    } catch (e) {
      console.warn("[score sheets] couldn't open", file.name, e);
      yield { name: file.name, error: "This file couldn't be opened. Use a PDF, JPG or PNG." };
    }
  }
}

function blank(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Looks for the QR code on the whole page, then in overlapping quarters where it appears larger. */
function findQr(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const { width: W, height: H } = canvas;
  const w = Math.round(W * 0.6), h = Math.round(H * 0.6);
  const areas = [[0, 0, W, H], [W - w, 0, w, h], [0, 0, w, h], [W - w, H - h, w, h], [0, H - h, w, h]] as const;
  for (const [x, y, aw, ah] of areas) {
    const hit = jsQR(ctx.getImageData(x, y, aw, ah).data, aw, ah, { inversionAttempts: "dontInvert" });
    if (!hit?.data.startsWith(QR_PREFIX)) continue;
    const code = hit.data.slice(QR_PREFIX.length);
    if (!isSheetCode(code)) continue;
    const at = (p: { x: number; y: number }) => ({ x: p.x + x, y: p.y + y });
    const l = hit.location;
    return { code, corners: { tl: at(l.topLeftCorner), tr: at(l.topRightCorner), br: at(l.bottomRightCorner), bl: at(l.bottomLeftCorner) } };
  }
  return null;
}

function toJpeg(g: Gray) {
  const canvas = blank(g.width, g.height);
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(g.width, g.height);
  for (let i = 0, j = 0; i < g.data.length; i++, j += 4) {
    img.data[j] = img.data[j + 1] = img.data[j + 2] = g.data[i]!;
    img.data[j + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.6);
}

function shrink(canvas: HTMLCanvasElement) {
  const k = Math.min(1, 1250 / Math.max(canvas.width, canvas.height));
  const small = blank(canvas.width * k, canvas.height * k);
  small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL("image/jpeg", 0.6);
}

/** Reads one page. `criteriaFor` gives the printed categories of a sheet code, or null when it isn't ours. */
export function scanPage(name: string, canvas: HTMLCanvasElement, criteriaFor: (code: string) => SheetCriterion[] | null): ScannedPage {
  const qr = findQr(canvas);
  if (!qr) return { name, code: null, rows: null, image: shrink(canvas), straight: false };
  const criteria = criteriaFor(qr.code);
  if (!criteria) return { name, code: qr.code, rows: null, image: shrink(canvas), straight: false };
  const g = toGray(canvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
  const mapping = locatePage(g, qr.corners);
  if (!mapping) return { name, code: qr.code, rows: null, image: shrink(canvas), straight: false };
  // A box under this many pixels is too blurry to judge fairly.
  const a = project(mapping, 200, 400), b = project(mapping, 213, 400);
  const sharp = Math.hypot(a.x - b.x, a.y - b.y) >= 9;
  const reading = sharp ? readMarks(g, mapping, layoutSheet(criteria), criteria) : null;
  return { name, code: qr.code, rows: reading?.rows ?? null, image: toJpeg(flatten(g, mapping, KEEP_SCALE)), straight: true };
}
