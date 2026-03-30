import { Router, type Router as RouterType } from "express";
import sharp from "sharp";
import { prisma } from "@repo/db";
import { createStorage } from "@repo/storage";
import { createJobSchema } from "@repo/shared";
import { upload } from "../middleware/upload.js";
import { imageQueue } from "../services/queue.js";

const router: RouterType = Router();

let _storage: ReturnType<typeof createStorage> | null = null;
function getStorage() {
  if (!_storage) _storage = createStorage();
  return _storage;
}

/**
 * POST /api/jobs
 * Upload an image and create a processing job.
 *
 * Body (multipart/form-data):
 *   image: file
 *   style: "GRID" | "HALFTONE"
 *   params: JSON string of rendering params
 */
router.post("/", upload.single("image"), async (req, res, next) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "No image file provided" });
      return;
    }

    // Parse & validate params
    let style: string;
    let params: Record<string, unknown>;
    try {
      style = req.body.style;
      params = req.body.params
        ? JSON.parse(req.body.params)
        : {};
    } catch {
      res.status(400).json({ error: "Invalid params JSON" });
      return;
    }

    const validated = createJobSchema.safeParse({ style, params });
    if (!validated.success) {
      res.status(400).json({
        error: "Validation failed",
        details: validated.error.flatten(),
      });
      return;
    }

    // Get image metadata
    const metadata = await sharp(file.buffer).metadata();

    // Create or get a default user (no auth in MVP)
    const defaultUser = await prisma.user.upsert({
      where: { email: "anonymous@imageartplatform.local" },
      update: {},
      create: { email: "anonymous@imageartplatform.local", name: "Anonymous" },
    });

    // Upload source image to storage
    const ext = file.mimetype.split("/")[1] || "png";
    const storageKey = `sources/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    await getStorage().upload(storageKey, file.buffer, file.mimetype);

    // Create ImageAsset for source
    const sourceAsset = await prisma.imageAsset.create({
      data: {
        filename: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        width: metadata.width ?? null,
        height: metadata.height ?? null,
        storageProvider: process.env.STORAGE_PROVIDER === "s3" ? "S3" : "LOCAL",
        storagePath: storageKey,
        publicUrl: await getStorage().getUrl(storageKey),
        userId: defaultUser.id,
      },
    });

    // Create ImageJob
    const imageJob = await prisma.imageJob.create({
      data: {
        style: validated.data.style,
        params: validated.data.params as any,
        userId: defaultUser.id,
        sourceAssetId: sourceAsset.id,
        status: "QUEUED",
      },
    });

    // Enqueue BullMQ job
    const bullJob = await imageQueue.add("process-image", {
      imageJobId: imageJob.id,
      sourceAssetId: sourceAsset.id,
      style: validated.data.style,
      params: validated.data.params,
    });

    // Update DB with bullmq job ID
    await prisma.imageJob.update({
      where: { id: imageJob.id },
      data: { bullmqJobId: bullJob.id },
    });

    res.status(201).json({
      jobId: imageJob.id,
      bullmqJobId: bullJob.id,
      status: "QUEUED",
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/jobs/:id/status
 * Poll job status and progress.
 */
router.get("/:id/status", async (req, res, next) => {
  try {
    const job = await prisma.imageJob.findUnique({
      where: { id: req.params.id },
      include: { resultAsset: true },
    });

    if (!job) {
      res.status(404).json({ error: "Job not found" });
      return;
    }

    // Try to get live progress from BullMQ
    let liveProgress = job.progress;
    if (job.bullmqJobId) {
      const bullJob = await imageQueue.getJob(job.bullmqJobId);
      if (bullJob) {
        const progress = bullJob.progress;
        if (typeof progress === "number") {
          liveProgress = progress;
        }
      }
    }

    // Extract palette from metadata if available
    const metadata = job.metadata as Record<string, unknown> | null;
    const palette = metadata?.palette ?? null;
    const paintByNumbersUrl = (metadata?.paintByNumbersUrl as string) ?? null;

    res.json({
      jobId: job.id,
      state: job.status,
      progress: liveProgress,
      resultUrl: job.resultAsset?.publicUrl ?? null,
      errorMessage: job.errorMessage ?? null,
      palette,
      paintByNumbersUrl,
      style: job.style,
      sourceAssetId: (job as any).sourceAssetId ?? null,
      params: job.params as Record<string, unknown> | null,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/jobs/:id
 * Full job detail including source and result.
 */
router.get("/:id", async (req, res, next) => {
  try {
    const job = await prisma.imageJob.findUnique({
      where: { id: req.params.id },
      include: { sourceAsset: true, resultAsset: true },
    });

    if (!job) {
      res.status(404).json({ error: "Job not found" });
      return;
    }

    res.json({
      jobId: job.id,
      state: job.status,
      progress: job.progress,
      style: job.style,
      params: job.params,
      sourceUrl: job.sourceAsset.publicUrl ?? await getStorage().getUrl(job.sourceAsset.storagePath),
      resultUrl: job.resultAsset?.publicUrl ?? null,
      createdAt: job.createdAt.toISOString(),
      completedAt: job.completedAt?.toISOString() ?? null,
    });
  } catch (err) {
    next(err);
  }
});

export { router as jobRoutes };

/**
 * POST /api/jobs/:id/refine
 * Create a new refined job based on an existing completed GRID job.
 */
router.post("/:id/refine", async (req, res, next) => {
  try {
    const original = await prisma.imageJob.findUnique({
      where: { id: req.params.id },
      include: { sourceAsset: true },
    });

    if (!original) {
      res.status(404).json({ error: "Job not found" });
      return;
    }
    if (original.style !== "GRID") {
      res.status(400).json({ error: "Refine is only available for GRID jobs" });
      return;
    }
    if (original.status !== "COMPLETED") {
      res.status(400).json({ error: "Can only refine completed jobs" });
      return;
    }

    const originalParams = original.params as Record<string, unknown>;
    const refinedParams = { ...originalParams, refined: true };

    // Create new ImageJob with refined flag
    const imageJob = await prisma.imageJob.create({
      data: {
        style: "GRID",
        params: refinedParams as any,
        userId: original.userId,
        sourceAssetId: original.sourceAssetId,
        status: "QUEUED",
      },
    });

    const bullJob = await imageQueue.add("process-image", {
      imageJobId: imageJob.id,
      sourceAssetId: original.sourceAssetId,
      style: "GRID",
      params: refinedParams,
    });

    await prisma.imageJob.update({
      where: { id: imageJob.id },
      data: { bullmqJobId: bullJob.id },
    });

    res.status(201).json({
      jobId: imageJob.id,
      bullmqJobId: bullJob.id,
      status: "QUEUED",
    });
  } catch (err) {
    next(err);
  }
});
