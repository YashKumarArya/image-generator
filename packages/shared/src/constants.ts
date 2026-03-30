export const QUEUE_NAME = "image-processing" as const;

export const JOB_STATUSES = [
  "PENDING",
  "QUEUED",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
] as const;

export const STYLE_TYPES = [
  "GRID",
  "HALFTONE",
] as const;

export const DEFAULT_PARAMS = {
  GRID: {
    gridSize: 10,
    contrast: 1.2,
    brightness: 1.0,
    backgroundColor: "#ffffff",
    fillColor: "#000000",
    intensity: 5,
    colorMode: true,
    lineWidth: 1,
    lineColor: "#2a2a2a",
  },
  HALFTONE: {
    dotSpacing: 8,
    maxRadius: 4,
    contrast: 1.2,
    brightness: 1.0,
    backgroundColor: "#ffffff",
    dotColor: "#000000",
    gamma: 1.8,
    angle: 0,
    shape: "circle" as const,
    colorMode: false,
  },
} as const;
