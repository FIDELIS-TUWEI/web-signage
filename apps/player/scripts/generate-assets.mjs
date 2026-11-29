/**
 * Generates the player's launcher icon, adaptive icon, splash and Android TV
 * banner from vector source, so the brand mark lives in code.
 *   node scripts/generate-assets.mjs
 */
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "assets");
mkdirSync(out, { recursive: true });

const BG = "#0F172A";
const ACCENT = "#818CF8";
const PULSE = "M0 50 H28 L36 22 L48 80 L58 36 L64 50 H100";

const mark = (size, stroke) =>
  `<svg x="${(1024 - size) / 2}" y="${(1024 - size) / 2}" width="${size}" height="${size}" viewBox="-4 0 108 100">
     <path d="${PULSE}" fill="none" stroke="${ACCENT}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>
   </svg>`;

const square = (inner, bg = true) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${bg ? `<rect width="1024" height="1024" rx="0" fill="${BG}"/>` : ""}${inner}</svg>`,
  );

const banner = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180">
  <rect width="320" height="180" fill="${BG}"/>
  <svg x="22" y="50" width="80" height="80" viewBox="-4 0 108 100">
    <path d="${PULSE}" fill="none" stroke="${ACCENT}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
  <text x="112" y="88" font-family="Segoe UI, Roboto, Arial, sans-serif" font-size="34" font-weight="700" fill="#F8FAFC">Pulse</text>
  <text x="112" y="120" font-family="Segoe UI, Roboto, Arial, sans-serif" font-size="20" fill="#94A3B8">Digital Signage</text>
</svg>`);

await sharp(square(mark(640, 7)))
  .png()
  .toFile(join(out, "icon.png"));
// Adaptive icon foreground: transparent, mark within the 66% safe zone.
await sharp(square(mark(520, 7), false))
  .png()
  .toFile(join(out, "adaptive-icon.png"));
await sharp(square(mark(420, 6)))
  .png()
  .toFile(join(out, "splash.png"));
await sharp(banner).png().toFile(join(out, "tv-banner.png"));
console.warn("assets written to", out);
