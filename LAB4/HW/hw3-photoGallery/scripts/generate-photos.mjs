// Generates the gallery's placeholder "photos" as SVG files in public/photos.
// Run: node scripts/generate-photos.mjs   (output is committed)
import { mkdirSync, writeFileSync } from "node:fs";
import { gallery } from "../src/data/photos.js";

const escapeXml = (text) => text.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);

mkdirSync("public/photos", { recursive: true });
for (const photo of gallery.photos) {
    const { hue } = photo;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" width="1200" height="800">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${hue} 70% 22%)"/>
      <stop offset="1" stop-color="hsl(${(hue + 60) % 360} 75% 45%)"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#g)"/>
  <circle cx="900" cy="260" r="180" fill="hsl(${(hue + 180) % 360} 80% 60% / 0.35)"/>
  <path d="M0 640 L300 470 L520 590 L800 400 L1200 620 L1200 800 L0 800 Z" fill="hsl(${hue} 60% 12% / 0.8)"/>
  <text x="60" y="730" font-family="system-ui, sans-serif" font-size="64" font-weight="700" fill="#ffffff">${escapeXml(photo.title)}</text>
</svg>
`;
    writeFileSync(`public/photos/${photo.id}.svg`, svg);
}
console.log(`Wrote ${gallery.photos.length} SVG photos to public/photos/`);
