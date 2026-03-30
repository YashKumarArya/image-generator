import { z } from "zod";
import { STYLE_TYPES } from "./constants";

export const gridParamsSchema = z.object({
  gridSize: z.number().int().min(3).max(50).default(10),
  contrast: z.number().min(0.5).max(2.5).default(1.2),
  brightness: z.number().min(0.5).max(2.0).default(1.0),
  backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  fillColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#000000"),
  intensity: z.number().min(1).max(10).default(5),
  colorMode: z.boolean().default(true),
  lineWidth: z.number().int().min(0).max(5).default(1),
  lineColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2a2a2a"),
  refined: z.boolean().default(false),
});

export const halftoneParamsSchema = z.object({
  dotSpacing: z.number().int().min(3).max(30).default(8),
  maxRadius: z.number().min(1).max(15).default(4),
  contrast: z.number().min(0.5).max(2.5).default(1.2),
  brightness: z.number().min(0.5).max(2.0).default(1.0),
  backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  dotColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#000000"),
  gamma: z.number().min(0.5).max(3.0).default(1.8),
  angle: z.number().min(0).max(90).default(0),
  shape: z.enum(["circle", "square", "diamond"]).default("circle"),
  colorMode: z.boolean().default(false),
});

/**
 * Use discriminatedUnion on "style" so the correct params schema is picked
 * based on the style field, rather than z.union which tries schemas in order
 * and always matches gridParamsSchema first (because all fields have defaults).
 */
export const createJobSchema = z.discriminatedUnion("style", [
  z.object({ style: z.literal("GRID"), params: gridParamsSchema }),
  z.object({ style: z.literal("HALFTONE"), params: halftoneParamsSchema }),
]);

export type CreateJobInput = z.infer<typeof createJobSchema>;
