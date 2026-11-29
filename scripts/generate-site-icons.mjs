// Raster fallbacks for search engines and devices, derived from the existing vector logo.
// Run: node scripts/generate-site-icons.mjs. No new dependency: sharp ships with Next.js.
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");
const svg = await readFile(join(root, "src/app/icon.svg"));
const png = (size) => sharp(svg).resize(size, size).png().toBuffer();
await mkdir(join(root, "public/images"), { recursive: true });
await writeFile(join(root, "public/images/logo.png"), await png(512));
await writeFile(join(root, "src/app/apple-icon.png"), await png(180));

// ICO permits PNG entries. Include a 96px image as well as the usual small browser sizes.
const sizes = [16, 32, 48, 96];
const images = await Promise.all(sizes.map(png));
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
images.forEach((data, index) => {
  const entry = 6 + index * 16;
  header[entry] = sizes[index];
  header[entry + 1] = sizes[index];
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(data.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += data.length;
});
await writeFile(join(root, "src/app/favicon.ico"), Buffer.concat([header, ...images]));
console.log("Generated favicon.ico, apple-icon.png and images/logo.png from icon.svg.");
