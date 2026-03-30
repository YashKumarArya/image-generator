import { Job } from "bullmq";
import { prisma } from "@repo/db";
import { createStorage } from "@repo/storage";
import type { GridParams, HalftoneParams } from "@repo/shared";
import { preprocessImage } from "../preprocessing.js";
import { renderGrid } from "../renderers/grid.js";
import { renderHalftone } from "../renderers/halftone.js";
import sharp from "sharp";

/** Bump this whenever the rendering pipeline changes.
 *  Logged on every job so stale-worker issues are immediately obvious. */
const RENDERER_VERSION = "2.1.0-grid-lines";

let _storage: ReturnType<typeof createStorage> | null = null;
function getStorage() {
  if (!_storage) _storage = createStorage();
  return _storage;
}

interface ProcessImageData {
  imageJobId: string;
  sourceAssetId: string;
  style: "GRID" | "HALFTONE";
  params: GridParams | HalftoneParams;
}

export async function processImage(job: Job<ProcessImageData>) {
  const { imageJobId, sourceAssetId, style, params } = job.data;

  try {
    // Mark job as processing
    await prisma.imageJob.update({
      where: { id: imageJobId },
      data: { status: "PROCESSING", startedAt: new Date() },
    });

    // ── Step 1: Download source image ──────────────────────────────
    await job.updateProgress(10);
    const sourceAsset = await prisma.imageAsset.findUniqueOrThrow({
      where: { id: sourceAssetId },
    });
    const storage = getStorage();
    const sourceBuffer = await storage.download(sourceAsset.storagePath);
    console.log(`   📷 Source: ${sourceAsset.filename} (${sourceBuffer.length} bytes)`);

    // ── Step 2: Preprocess ─────────────────────────────────────────
    await job.updateProgress(30);
    const contrast = "contrast" in params ? (params as any).contrast : 1.2;
    const brightness = "brightness" in params ? (params as any).brightness : 1.0;

    // Always extract RGB data — grid always uses colour, halftone may use it
    const { pixelData, rgbData, width, height } = await preprocessImage(sourceBuffer, {
      maxDimension: 2000,
      contrast,
      brightness,
      sharpenSigma: 1.0,
      extractColor: true,
    });
    console.log(`   ⚙️  Preprocessed: ${width}×${height} (+ RGB)`);

    // ── Step 3: Render ─────────────────────────────────────────────
    await job.updateProgress(50);
    let outputBuffer: Buffer;
    console.log(`   🎯 Renderer v${RENDERER_VERSION} | style=${style} | params=${JSON.stringify(params)}`);

    // Palette data (populated for GRID jobs)
    let palette: { color: string; count: number }[] | null = null;
    let paintByNumbersBuffer: Buffer | null = null;

    if (style === "GRID") {
      const gridParams = params as GridParams;
      // Sanity check: reject halftone-specific keys that would indicate wrong params
      if ('dotSpacing' in gridParams || 'gamma' in gridParams || 'shape' in gridParams) {
        console.warn(`   ⚠️  Grid job received halftone params — possible style/param mismatch!`);
      }
      // Force colorMode true unless the user explicitly opted out via the UI.
      // Handles legacy jobs stored with colorMode:false or missing field.
      const useColor = gridParams.colorMode !== false || !('lineWidth' in gridParams);
      const gridResult = renderGrid(pixelData, width, height, {
        gridSize: gridParams.gridSize ?? 10,
        backgroundColor: gridParams.backgroundColor ?? "#ffffff",
        fillColor: gridParams.fillColor ?? "#000000",
        intensity: gridParams.intensity ?? 5,
        colorMode: useColor,
        lineWidth: gridParams.lineWidth ?? 1,
        lineColor: gridParams.lineColor ?? "#2a2a2a",
        rgbData,
        refined: gridParams.refined ?? false,
      });
      outputBuffer = gridResult.buffer;
      palette = gridResult.palette;
      paintByNumbersBuffer = gridResult.paintByNumbersBuffer;
      console.log(`   🔲 Grid rendered (${outputBuffer.length} bytes, ${palette.length} palette colours, PBN ${paintByNumbersBuffer.length} bytes)`);
    } else if (style === "HALFTONE") {
      const halftoneParams = params as HalftoneParams;
      outputBuffer = renderHalftone(pixelData, width, height, {
        dotSpacing: halftoneParams.dotSpacing,
        maxRadius: halftoneParams.maxRadius,
        backgroundColor: halftoneParams.backgroundColor,
        dotColor: halftoneParams.dotColor,
        gamma: halftoneParams.gamma ?? 1.8,
        angle: halftoneParams.angle ?? 0,
        shape: halftoneParams.shape ?? "circle",
        colorMode: halftoneParams.colorMode ?? false,
        rgbData,
      });
      console.log(`   ⚫ Halftone rendered (${outputBuffer.length} bytes)`);
    } else {
      throw new Error(`Unknown style: ${style}`);
    }

    // ── Step 3b: Optimise PNG output with Sharp ────────────────────
    await job.updateProgress(75);
    const optimised = await sharp(outputBuffer)
      .png({ compressionLevel: 9, effort: 7, palette: false })
      .toBuffer();
    console.log(`   📦 Optimised PNG: ${outputBuffer.length} → ${optimised.length} bytes (${Math.round((1 - optimised.length / outputBuffer.length) * 100)}% smaller)`);

    // Optimise & upload paint-by-numbers companion if available
    let pbnUrl: string | null = null;
    if (paintByNumbersBuffer) {
      const pbnOptimised = await sharp(paintByNumbersBuffer)
        .png({ compressionLevel: 9, effort: 7, palette: false })
        .toBuffer();
      const pbnKey = `results/pbn-${Date.now()}-${imageJobId}.png`;
      await storage.upload(pbnKey, pbnOptimised, "image/png");
      pbnUrl = await storage.getUrl(pbnKey);
      console.log(`   🎨 PBN: ${paintByNumbersBuffer.length} → ${pbnOptimised.length} bytes, uploaded`);
    }

    // ── Step 4: Upload result ──────────────────────────────────────
    await job.updateProgress(85);
    const resultKey = `results/${Date.now()}-${imageJobId}.png`;
    await storage.upload(resultKey, optimised, "image/png");

    // ── Step 5: Create result asset & update job ───────────────────
    await job.updateProgress(95);
    // Read back actual dimensions from the optimised buffer (may differ
    // from source width/height when the renderer uses a scale factor).
    const outputMeta = await sharp(optimised).metadata();
    const outWidth = outputMeta.width ?? width;
    const outHeight = outputMeta.height ?? height;

    const resultAsset = await prisma.imageAsset.create({
      data: {
        filename: `${style.toLowerCase()}-${imageJobId}.png`,
        mimeType: "image/png",
        size: optimised.length,
        width: outWidth,
        height: outHeight,
        storageProvider:
          process.env.STORAGE_PROVIDER === "s3" ? "S3" : "LOCAL",
        storagePath: resultKey,
        publicUrl: await storage.getUrl(resultKey),
        userId: sourceAsset.userId,
      },
    });

    await prisma.imageJob.update({
      where: { id: imageJobId },
      data: {
        status: "COMPLETED",
        progress: 100,
        resultAssetId: resultAsset.id,
        completedAt: new Date(),
        ...(palette
          ? { metadata: { palette, ...(pbnUrl ? { paintByNumbersUrl: pbnUrl } : {}) } }
          : {}),
      },
    });

    await job.updateProgress(100);
    console.log(`   ✅ Job ${imageJobId} completed`);

    return { resultAssetId: resultAsset.id, outputPath: resultKey };
  } catch (error) {
    // Mark job as failed
    const message =
      error instanceof Error ? error.message : "Unknown error";
    await prisma.imageJob.update({
      where: { id: imageJobId },
      data: {
        status: "FAILED",
        errorMessage: message,
      },
    });
    throw error;
  }
}
