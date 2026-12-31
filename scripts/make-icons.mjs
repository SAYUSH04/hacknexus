/*
 * Draws every fixed-colour copy of the logo (browser tab, phone home screen,
 * notifications). Run after changing the logo: node scripts/make-icons.mjs
 * The logo inside the app is components/common/logo.tsx; keep the two in step.
 */
import { writeFile } from "node:fs/promises";
import sharp from "sharp";

const FRAME = "#3a3d5c", INK = "#23263f", PASTEL = "#cdd4ff", LIME = "#dcf3a6", PINK = "#fad6ea", CANVAS = "#f7f6fb";

const head = `<path d="M17 9V6" stroke="${FRAME}" stroke-width="2.2"/><circle cx="17" cy="4.2" r="3.3" fill="${LIME}" stroke="${FRAME}" stroke-width="1.6"/><rect x="1.5" y="8.5" width="31" height="24.5" rx="7.5" fill="${PASTEL}" stroke="${FRAME}" stroke-width="1.8"/>`;

// Full logo: the N is Nexi's eyes, with a smile and cheeks underneath.
const face = `${head}<rect x="5" y="12" width="24" height="17.5" rx="4.5" fill="#fff"/><path d="M10.5 23V13.8h3.2l6.6 5.6v-5.6h3.2V23h-3.2l-6.6-5.6V23z" fill="${INK}"/><path d="M13.6 25.3q3.4 2.6 6.8 0" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/><ellipse cx="7.9" cy="24" rx="1.5" ry="1.1" fill="${PINK}"/><ellipse cx="26.1" cy="24" rx="1.5" ry="1.1" fill="${PINK}"/>`;

// Browser tabs are about 16 px, where the smile turns to mush: a bigger N instead.
const BIG_N = "M9.5 27.5V14h4l7 7.4V14h4v13.5h-4l-7-7.4v7.4z";
const tab = `${head}<rect x="4.6" y="11.6" width="24.8" height="18.3" rx="4.8" fill="#fff"/><path d="${BIG_N}" fill="${INK}"/>`;

// Android tints the notification badge itself, so it is one colour with the N cut out.
const badge = `<mask id="n"><rect width="34" height="34" fill="#fff"/><path d="${BIG_N}" fill="#000"/></mask><g fill="#fff" mask="url(#n)"><circle cx="17" cy="4.2" r="3.6"/><rect x="16" y="6" width="2" height="4"/><rect x="1" y="9" width="32" height="24" rx="7.5"/></g>`;

const svg = (body, viewBox = "0 0 34 34") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;

/** The logo at `scale` of the canvas, centred, on an optional solid background. */
async function png(file, body, size, scale = 1, background) {
  const inner = Math.round(size * scale);
  const logo = await sharp(Buffer.from(svg(body)), { density: (72 * inner) / 34 }).resize(inner, inner).png().toBuffer();
  let out = sharp({ create: { width: size, height: size, channels: 4, background: background ?? { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: logo }]);
  if (background) out = out.removeAlpha();
  await out.png({ compressionLevel: 9 }).toFile(file);
}

await writeFile("app/icon.svg", `${svg(tab)}\n`);
await Promise.all([
  png("public/icons/icon-192.png", face, 192),
  png("public/icons/icon-512.png", face, 512),
  // Phones crop these to a circle or rounded square, so the logo stays well inside.
  png("public/icons/maskable-512.png", face, 512, 0.6, CANVAS),
  png("app/apple-icon.png", face, 180, 0.76, CANVAS),
  png("public/icons/badge-96.png", badge, 96),
]);
