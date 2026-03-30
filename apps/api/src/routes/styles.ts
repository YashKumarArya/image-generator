import { Router, type Router as RouterType } from "express";
import { prisma } from "@repo/db";

const router: RouterType = Router();

/**
 * GET /api/styles
 * Returns all public style presets.
 */
router.get("/", async (_req, res, next) => {
  try {
    const presets = await prisma.stylePreset.findMany({
      where: { isPublic: true },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        description: true,
        style: true,
        params: true,
        thumbnailUrl: true,
      },
    });

    res.json(presets);
  } catch (err) {
    next(err);
  }
});

export { router as styleRoutes };
