import { chromium } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, basename } from "node:path";
import { pathToFileURL } from "node:url";
import { STRAT_MEET_MAPS } from "../src/data/stratMeetMaps.ts";

const outputDir = resolve("public/maps/optimized");
await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ["--allow-file-access-from-files"] });
try {
  const page = await browser.newPage();
  for (const map of STRAT_MEET_MAPS) {
    const sourcePath = resolve("public", decodeURIComponent(map.src.replace(/^\\//, "")));
    const bytes = await readFile(sourcePath);
    if (!bytes.length) throw new Error("Empty source map: " + map.name);
    await page.goto(pathToFileURL(sourcePath).href);
    const encoded = await page.evaluate(({ maxEdge, quality }) => {
      const image = document.querySelector("img");
      if (!(image instanceof HTMLImageElement) || !image.naturalWidth) throw new Error("Map image failed to decode");
      const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable for WebP conversion");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { data: canvas.toDataURL("image/webp", quality), width:canvas.width, height:canvas.height };
    }, { maxEdge:2048, quality:0.86 });
    if (!encoded.data.startsWith("data:image/webp;base64,")) throw new Error("Browser did not encode WebP: " + map.name);
    const output = resolve(outputDir, basename(sourcePath).replace(/\\.[^.]+$/, ".webp"));
    await writeFile(output, Buffer.from(encoded.data.split(",")[1], "base64"));
    console.log(map.name + ": " + map.width + "x" + map.height + " -> " + encoded.width + "x" + encoded.height + " (" + output + ")");
  }
} finally {
  await browser.close();
}
