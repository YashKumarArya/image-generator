import { JOB_STATUSES, STYLE_TYPES } from "./constants";

// ── Status & Style enums ────────────────────────────────────────────
export type JobStatus = (typeof JOB_STATUSES)[number];
export type StyleType = (typeof STYLE_TYPES)[number];

// ── Rendering params ────────────────────────────────────────────────
export type HalftoneShape = "circle" | "square" | "diamond";

export interface GridParams {
  gridSize: number;
  contrast: number;
  brightness: number;
  backgroundColor: string;
  fillColor: string;
  /** Tone-curve intensity — sigmoid S-curve for pixel art.
   *  1 = gentle, 5 = default, 10 = extreme. */
  intensity: number;
  /** Use original image colours instead of fill colour. Default true */
  colorMode: boolean;
  /** Width of the grid lines in pixels. 0 = no lines. Default 1 */
  lineWidth: number;
  /** Colour of the grid lines (hex). Default "#2a2a2a" */
  lineColor: string;
  /** Refine palette to 8–12 perceptually grouped colors.
   *  Fewer colors, stronger contrast, cleaner visual blocks. */
  refined?: boolean;
}

export interface HalftoneParams {
  dotSpacing: number;
  maxRadius: number;
  contrast: number;
  brightness: number;
  backgroundColor: string;
  dotColor: string;
  /** Gamma correction. Default 1.8 */
  gamma: number;
  /** Halftone screen angle in degrees (0–90). Default 0 */
  angle: number;
  /** Dot shape. Default "circle" */
  shape: HalftoneShape;
  /** Use original image colours. Default false */
  colorMode: boolean;
}

export type RenderParams = GridParams | HalftoneParams;

// ── API payloads ────────────────────────────────────────────────────
export interface CreateJobPayload {
  style: StyleType;
  params: RenderParams;
}

export interface JobStatusResponse {
  jobId: string;
  state: JobStatus;
  progress: number;
  resultUrl?: string | null;
  errorMessage?: string | null;
}

export interface JobDetailResponse {
  jobId: string;
  state: JobStatus;
  progress: number;
  style: StyleType;
  params: RenderParams;
  sourceUrl: string;
  resultUrl?: string | null;
  createdAt: string;
  completedAt?: string | null;
}
