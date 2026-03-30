import { preprocessImage } from "./preprocessing.js";
import { renderGrid } from "./renderers/grid.js";
import { renderHalftone } from "./renderers/halftone.js";
import sharp from "sharp";
import fs from "fs";

async function main() {
  // Create a synthetic test image (300x200 with gradient)
  const width = 300, height = 200;
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      pixels[i] = Math.round(x / width * 255);       // R
      pixels[i+1] = Math.round(y / height * 255);     // G
      pixels[i+2] = Math.round(128 + 50 * Math.sin(x/10) * Math.sin(y/10)); // B
    }
  }
  const input = await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();

  console.log("Testing preprocessing with color extraction...");
  const { pixelData, rgbData, width: w, height: h } = await preprocessImage(input, {
    maxDimension: 300,
    contrast: 1.2,
    extractColor: true,
  });
  console.log("  Grayscale:", pixelData.length, "bytes, RGB:", rgbData?.length, "bytes");
  console.log("  Dimensions:", w, "x", h);

  console.log("\nRendering Grid (default, intensity=5)...");
  const g1 = renderGrid(pixelData, w, h, { gridSize: 8, intensity: 5 });
  console.log("  Output:", g1.buffer.length, "bytes,", g1.palette.length, "palette colours");

  console.log("Rendering Grid (color mode, thin lines)...");
  const g2 = renderGrid(pixelData, w, h, { gridSize: 8, intensity: 5, colorMode: true, rgbData, lineWidth: 1 });
  console.log("  Output:", g2.buffer.length, "bytes,", g2.palette.length, "palette colours");

  console.log("Rendering Grid (thick lines, high intensity)...");
  const g3 = renderGrid(pixelData, w, h, { gridSize: 10, intensity: 7, lineWidth: 2, lineColor: "#000000" });
  console.log("  Output:", g3.buffer.length, "bytes,", g3.palette.length, "palette colours");

  console.log("Rendering Grid (no lines)...");
  const g4 = renderGrid(pixelData, w, h, { gridSize: 12, intensity: 3, lineWidth: 0 });
  console.log("  Output:", g4.buffer.length, "bytes,", g4.palette.length, "palette colours");

  console.log("\nRendering Halftone (no rotation)...");
  const h1 = renderHalftone(pixelData, w, h, { dotSpacing: 6, maxRadius: 3, gamma: 1.8 });
  console.log("  Output:", h1.length, "bytes");

  console.log("Rendering Halftone (45deg rotation)...");
  const h2 = renderHalftone(pixelData, w, h, { dotSpacing: 6, maxRadius: 3, gamma: 1.8, angle: 45 });
  console.log("  Output:", h2.length, "bytes");

  console.log("Rendering Halftone (color, diamond dots)...");
  const h3 = renderHalftone(pixelData, w, h, { dotSpacing: 8, maxRadius: 4, gamma: 1.8, shape: "diamond", colorMode: true, rgbData });
  console.log("  Output:", h3.length, "bytes");

  // Save test outputs
  const outDir = "/Users/yashkumar/code/image/test-v2";
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outDir + "/grid-default.png", g1.buffer);
  fs.writeFileSync(outDir + "/grid-color-lines.png", g2.buffer);
  fs.writeFileSync(outDir + "/grid-thick-lines.png", g3.buffer);
  fs.writeFileSync(outDir + "/grid-no-lines.png", g4.buffer);
  fs.writeFileSync(outDir + "/halftone-0deg.png", h1);
  fs.writeFileSync(outDir + "/halftone-45deg.png", h2);
  fs.writeFileSync(outDir + "/halftone-diamond-color.png", h3);

  // PNG optimisation test
  const optimised = await sharp(g2.buffer).png({ compressionLevel: 9, effort: 7 }).toBuffer();
  console.log("\nPNG optimisation:", g2.buffer.length, "->", optimised.length, "(" + Math.round((1 - optimised.length / g2.buffer.length) * 100) + "% smaller)");

  console.log("\nAll V2 tests passed! 7 files saved to", outDir);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
