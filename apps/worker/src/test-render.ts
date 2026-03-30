/**
 * Standalone test script for the rendering engine.
 *
 * Usage:
 *   pnpm --filter @repo/worker test:render
 *   # or with a real image:
 *   pnpm --filter @repo/worker test:render -- path/to/image.jpg
 *
 * Outputs four files in ./test-output/:
 *   grid.png, halftone.png, grid.svg, halftone.svg
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { preprocessImage } from "./preprocessing.js";
import { renderGrid, renderGridSVG } from "./renderers/grid.js";
import { renderHalftone, renderHalftoneSVG } from "./renderers/halftone.js";

const OUTPUT_DIR = path.resolve("test-output");

async function generateTestImage(): Promise<Buffer> {
  // Create a 400x400 gradient image — left is dark, right is bright
  const width = 400;
  const height = 400;
  const channels = 3;
  const pixels = Buffer.alloc(width * height * channels);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      // Horizontal gradient
      const hGrad = Math.floor((x / width) * 255);
      // Vertical gradient for variety
      const vGrad = Math.floor((y / height) * 255);
      // Mix: radial-ish gradient
      const dist = Math.sqrt(
        ((x - width / 2) / width) ** 2 + ((y - height / 2) / height) ** 2,
      );
      const val = Math.floor(Math.min(255, (hGrad + vGrad) / 2 + dist * 100));
      pixels[idx] = val;
      pixels[idx + 1] = val;
      pixels[idx + 2] = val;
    }
  }

  return sharp(pixels, { raw: { width, height, channels } })
    .png()
    .toBuffer();
}

async function main() {
  console.log("🎨 Image Art Platform — Rendering Engine Test\n");

  // Resolve input
  const inputPath = process.argv[2];
  let inputBuffer: Buffer;

  if (inputPath) {
    console.log(`📷 Using input image: ${inputPath}`);
    inputBuffer = fs.readFileSync(path.resolve(inputPath));
  } else {
    console.log("📷 No input image provided — generating test gradient…");
    inputBuffer = await generateTestImage();
  }

  // Ensure output dir
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  // Preprocess (with colour extraction for grid colour mode)
  console.log("\n⚙️  Preprocessing…");
  const { pixelData, rgbData, width, height } = await preprocessImage(inputBuffer, {
    maxDimension: 800,
    contrast: 1.2,
    brightness: 1.0,
    sharpenSigma: 1.5,
    extractColor: true,
  });
  console.log(`   Image: ${width}×${height} (grayscale ${pixelData.length} bytes, RGB ${rgbData?.length ?? 0} bytes)`);

  // ── Grid (colour mode — production default) ───────────────────────
  console.log("\n🔲 Rendering grid (colour + lines)…");
  const gridResult = renderGrid(pixelData, width, height, {
    gridSize: 10,
    backgroundColor: "#ffffff",
    fillColor: "#000000",
    colorMode: true,
    rgbData,
    lineWidth: 1,
    lineColor: "#2a2a2a",
  });
  const gridPng = gridResult.buffer;
  const gridPngPath = path.join(OUTPUT_DIR, "grid.png");
  fs.writeFileSync(gridPngPath, gridPng);
  console.log(`   ✅ ${gridPngPath} (${(gridPng.length / 1024).toFixed(1)} KB, ${gridResult.palette.length} palette colours)`);

  const gridSvg = renderGridSVG(pixelData, width, height, {
    gridSize: 10,
    backgroundColor: "#ffffff",
    fillColor: "#000000",
    colorMode: true,
    rgbData,
    lineWidth: 1,
    lineColor: "#2a2a2a",
  });
  const gridSvgPath = path.join(OUTPUT_DIR, "grid.svg");
  fs.writeFileSync(gridSvgPath, gridSvg);
  console.log(`   ✅ ${gridSvgPath} (${(Buffer.byteLength(gridSvg) / 1024).toFixed(1)} KB)`);

  // ── Halftone ──────────────────────────────────────────────────────
  console.log("\n⚫ Rendering halftone…");
  const halftonePng = renderHalftone(pixelData, width, height, {
    dotSpacing: 8,
    maxRadius: 4,
    backgroundColor: "#ffffff",
    dotColor: "#000000",
  });
  const halftonePngPath = path.join(OUTPUT_DIR, "halftone.png");
  fs.writeFileSync(halftonePngPath, halftonePng);
  console.log(`   ✅ ${halftonePngPath} (${(halftonePng.length / 1024).toFixed(1)} KB)`);

  const halftoneSvg = renderHalftoneSVG(pixelData, width, height, {
    dotSpacing: 8,
    maxRadius: 4,
    backgroundColor: "#ffffff",
    dotColor: "#000000",
  });
  const halftoneSvgPath = path.join(OUTPUT_DIR, "halftone.svg");
  fs.writeFileSync(halftoneSvgPath, halftoneSvg);
  console.log(`   ✅ ${halftoneSvgPath} (${(Buffer.byteLength(halftoneSvg) / 1024).toFixed(1)} KB)`);

  // ── Different grid sizes (colour mode) ────────────────────────────
  console.log("\n🔲 Rendering grid variants…");
  for (const gridSize of [5, 15, 25]) {
    const result = renderGrid(pixelData, width, height, {
      gridSize,
      colorMode: true,
      rgbData,
      lineWidth: 1,
      lineColor: "#2a2a2a",
    });
    const p = path.join(OUTPUT_DIR, `grid-${gridSize}px.png`);
    fs.writeFileSync(p, result.buffer);
    console.log(`   ✅ ${p} (${(result.buffer.length / 1024).toFixed(1)} KB)`);
  }

  console.log("\n✨ Done! Check ./test-output/ for results.\n");
}

main().catch((err) => {
  console.error("❌ Error:", err);
  process.exit(1);
});
