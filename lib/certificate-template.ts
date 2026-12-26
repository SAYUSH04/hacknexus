import { z } from "zod";

// An organiser's own certificate design: where things go on it. Shared by the editor, the API and the PDF.

export const TEMPLATE_KINDS = ["PARTICIPATION", "AWARD"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

/** Vercel refuses answers over 4.5 MB, and every download carries the design. */
export const TEMPLATE_MAX_BYTES = 2.5 * 1024 * 1024;
/** Longest side the browser converts a design to: about 260 dpi on A4. */
export const TEMPLATE_PIXELS = 3000;
export const TEMPLATE_MIN_PIXELS = 600;
/** Longest side of the finished page in points (A4). */
const PAGE_LONG = 842;

export const TEMPLATE_FONTS = {
  serif: { label: "Classic", css: "bold 1em 'Times New Roman', Tinos, 'Liberation Serif', serif" },
  italic: { label: "Classic slanted", css: "italic bold 1em 'Times New Roman', Tinos, 'Liberation Serif', serif" },
  sans: { label: "Modern", css: "bold 1em Helvetica, Arial, 'Liberation Sans', sans-serif" },
} as const;

/** 0 to 1 across the page, from the top left. x and y are the middle of the item. */
const share = z.number().min(0).max(1);
const textBox = z.object({
  x: share,
  y: share,
  /** Widest the text may get. Longer text shrinks. */
  w: z.number().min(0.1).max(1),
  /** Points, on a page whose longest side is 842. */
  size: z.number().min(8).max(90),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Pick a colour."),
  font: z.enum(["serif", "italic", "sans"]),
});

export const templateLayoutSchema = z.object({
  name: textBox,
  award: textBox.extend({ show: z.boolean() }),
  qr: z.object({ x: share, y: share, w: z.number().min(0.06).max(0.25), show: z.boolean() }),
});
export type TemplateLayout = z.infer<typeof templateLayoutSchema>;

export const DEFAULT_LAYOUT: TemplateLayout = {
  name: { x: 0.5, y: 0.47, w: 0.7, size: 38, color: "#16181d", font: "serif" },
  award: { x: 0.5, y: 0.62, w: 0.6, size: 22, color: "#16181d", font: "serif", show: true },
  qr: { x: 0.9, y: 0.84, w: 0.1, show: true },
};

export const readLayout = (v: unknown): TemplateLayout => templateLayoutSchema.safeParse(v).data ?? DEFAULT_LAYOUT;

export function pageSize(t: { width: number; height: number }) {
  const k = PAGE_LONG / Math.max(t.width, t.height);
  return { width: t.width * k, height: t.height * k };
}

/** The white plate with the QR code and the certificate ID under it, in points. */
export function qrPlate(layout: TemplateLayout, page: { width: number; height: number }) {
  const width = layout.qr.w * page.width;
  const pad = width * 0.07;
  const code = width * 0.105;
  const height = width + code + pad * 0.6;
  // Kept on the page, so it can always be scanned.
  const clamp = (v: number, half: number, max: number) => Math.min(max - half, Math.max(half, v));
  return { width, height, pad, code, x: clamp(layout.qr.x * page.width, width / 2, page.width), y: clamp(layout.qr.y * page.height, height / 2, page.height) };
}
