import { chromium } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, basename } from "node:path";

const manifestSource = await readFile("src/data/stratMeetMaps.ts", "utf8");
const STRAT_MEET_MAPS = [...manifestSource.matchAll(/\{ id: "([^"]+)", name: "([^"]+)", src: "([^"]+)",(?: optimizedSrc: "[^"]+",)? width: (\d+), height: (\d+), format: "(JPEG|PNG)"/g)]
  .map(m => ({ id:m[1], name:m[2], src:m[3], width:Number(m[4]), height:Number(m[5]), format:m[6] }));
if (STRAT_MEET_MAPS.length !== 7) throw new Error("Expected seven source maps in stratMeetMaps.ts");

const outputDir = resolve("public/maps/optimized");
await mkdir(outputDir, { recursive: true });
let browser;
try {
  try {
    browser = await chromium.launch({ headless: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/executable doesn.t exist|browser.*not.*installed|could not find.*browser/i.test(message)) {
      console.warn("Playwright Chromium is unavailable; skipping optional WebP generation. The app will use original map assets.");
      process.exit(0);
    }
    throw error;
  }
  const page = await browser.newPage();
  for (const map of STRAT_MEET_MAPS) {
    const relative = decodeURIComponent(map.src.startsWith("/") ? map.src.slice(1) : map.src);
    const sourcePath = resolve("public", relative);
    const bytes = await readFile(sourcePath);
    if (!bytes.length) throw new Error("Empty source map: " + map.name);
    const mime = map.format === "PNG" ? "image/png" : "image/jpeg";
    const encoded = await page.evaluate(async ({ source, mime, maxEdge, quality }) => {
      const image = new Image();
      image.src = "data:" + mime + ";base64," + source;
      await image.decode();
      if (!image.naturalWidth) throw new Error("Map image failed to decode");
      const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable for WebP conversion");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { data: canvas.toDataURL("image/webp", quality), width:canvas.width, height:canvas.height };
    }, { source:bytes.toString("base64"), mime, maxEdge:2048, quality:0.86 });
    if (!encoded.data.startsWith("data:image/webp;base64,")) throw new Error("Browser did not encode WebP: " + map.name);
    const output = resolve(outputDir, basename(sourcePath).replace(/\.[^.]+$/, ".webp"));
    await writeFile(output, Buffer.from(encoded.data.split(",")[1], "base64"));
    console.log(map.name + ": " + map.width + "x" + map.height + " -> " + encoded.width + "x" + encoded.height);
  }
} finally {
  if (browser) await browser.close();
}
