import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import {
  IntegralImage,
  IntegralImageRGB,
  buildGammaLUT,
  rgbToHex,
} from "./utils.js";

export type HalftoneShape = "circle" | "square" | "diamond";

export interface HalftoneRenderOptions {
  /** Spacing between dot centres in pixels. Default 8 */
  dotSpacing?: number;
  /** Maximum dot radius in pixels. Default 4 */
  maxRadius?: number;
  /** Background colour (hex). Default "#ffffff" */
  backgroundColor?: string;
  /** Dot colour (hex). Default "#000000". Ignored when colorMode=true */
  dotColor?: string;
  /** Minimum radius fraction to draw. Default 0.05 */
  minRadiusFraction?: number;
  /** Gamma correction. Default 1.8 */
  gamma?: number;
  /** Halftone screen angle in degrees (0–90). Classic print uses 45°. Default 0 */
  angle?: number;
  /** Dot shape. Default "circle" */
  shape?: HalftoneShape;
  /** Use original image colours per dot. Default false */
  colorMode?: boolean;
  /** RGB pixel data (3 bytes/pixel). Required when colorMode=true */
  rgbData?: Buffer;
}

/**
 * Renders a grayscale pixel buffer as a halftone pattern.
 *
 * Improvements over v1:
 *   • Integral-image for O(1) per-dot brightness
 *   • Gamma-corrected mapping
 *   • Screen angle rotation (like real print halftone screens)
 *   • Multiple dot shapes
 *   • Colour mode
 */
export function renderHalftone(
  pixelData: Buffer,
  width: number,
  height: number,
  options: HalftoneRenderOptions = {},
): Buffer {
  const {
    dotSpacing = 8,
    maxRadius = 4,
    backgroundColor = "#ffffff",
    dotColor = "#000000",
    minRadiusFraction = 0.05,
    gamma = 1.8,
    angle = 0,
    shape = "circle",
    colorMode = false,
    rgbData,
  } = options;

  const sat = new IntegralImage(pixelData, width, height);
  const satRGB = colorMode && rgbData ? new IntegralImageRGB(rgbData, width, height) : null;
  const gammaLUT = buildGammaLUT(gamma);

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  // Fill background
  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, width, height);

  if (!colorMode) ctx.fillStyle = dotColor;

  if (angle === 0) {
    // ── Non-rotated fast path ──────────────────────────────────────
    const cols = Math.ceil(width / dotSpacing);
    const rows = Math.ceil(height / dotSpacing);

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const cellX = col * dotSpacing;
        const cellY = row * dotSpacing;

        const brightness = sat.average(cellX, cellY, dotSpacing, dotSpacing);
        const radiusFraction = gammaLUT[Math.round(brightness)];
        if (radiusFraction < minRadiusFraction) continue;

        const radius = radiusFraction * maxRadius;
        const cx = cellX + dotSpacing / 2;
        const cy = cellY + dotSpacing / 2;

        if (colorMode && satRGB) {
          const [r, g, b] = satRGB.average(cellX, cellY, dotSpacing, dotSpacing);
          ctx.fillStyle = rgbToHex(r, g, b);
        }

        drawDot(ctx, shape, cx, cy, radius);
      }
    }
  } else {
    // ── Rotated halftone screen ────────────────────────────────────
    const rad = (angle * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);

    // We need to cover the entire image even when rotated.
    // Expand the iteration bounds to include all corners.
    const diagonal = Math.sqrt(width * width + height * height);
    const halfDiag = diagonal / 2;
    const imgCX = width / 2;
    const imgCY = height / 2;

    const startU = -halfDiag;
    const endU = halfDiag;
    const startV = -halfDiag;
    const endV = halfDiag;

    for (let v = startV; v < endV; v += dotSpacing) {
      for (let u = startU; u < endU; u += dotSpacing) {
        // Rotate from grid space to image space
        const cx = imgCX + u * cosA - v * sinA;
        const cy = imgCY + u * sinA + v * cosA;

        // Skip dots outside the image
        if (cx < -maxRadius || cx > width + maxRadius || cy < -maxRadius || cy > height + maxRadius) continue;

        // Sample brightness at this position
        const sampleX = Math.round(cx - dotSpacing / 2);
        const sampleY = Math.round(cy - dotSpacing / 2);
        const brightness = sat.average(sampleX, sampleY, dotSpacing, dotSpacing);
        const radiusFraction = gammaLUT[Math.round(brightness)];
        if (radiusFraction < minRadiusFraction) continue;

        const radius = radiusFraction * maxRadius;

        if (colorMode && satRGB) {
          const [r, g, b] = satRGB.average(sampleX, sampleY, dotSpacing, dotSpacing);
          ctx.fillStyle = rgbToHex(r, g, b);
        }

        drawDot(ctx, shape, cx, cy, radius);
      }
    }
  }

  return canvas.toBuffer("image/png");
}

function drawDot(
  ctx: SKRSContext2D,
  shape: HalftoneShape,
  cx: number,
  cy: number,
  radius: number,
): void {
  switch (shape) {
    case "square":
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      break;
    case "diamond":
      ctx.beginPath();
      ctx.moveTo(cx, cy - radius);
      ctx.lineTo(cx + radius, cy);
      ctx.lineTo(cx, cy + radius);
      ctx.lineTo(cx - radius, cy);
      ctx.closePath();
      ctx.fill();
      break;
    case "circle":
    default:
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
}

/**
 * Renders the same halftone pattern as an SVG string (scalable, no raster).
 */
export function renderHalftoneSVG(
  pixelData: Buffer,
  width: number,
  height: number,
  options: HalftoneRenderOptions = {},
): string {
  const {
    dotSpacing = 8,
    maxRadius = 4,
    backgroundColor = "#ffffff",
    dotColor = "#000000",
    minRadiusFraction = 0.05,
    gamma = 1.8,
    colorMode = false,
    rgbData,
  } = options;

  const cols = Math.ceil(width / dotSpacing);
  const rows = Math.ceil(height / dotSpacing);
  const svgWidth = cols * dotSpacing;
  const svgHeight = rows * dotSpacing;

  const sat = new IntegralImage(pixelData, width, height);
  const satRGB = colorMode && rgbData ? new IntegralImageRGB(rgbData, width, height) : null;
  const gammaLUT = buildGammaLUT(gamma);
  const elements: string[] = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cellX = col * dotSpacing;
      const cellY = row * dotSpacing;

      const brightness = sat.average(cellX, cellY, dotSpacing, dotSpacing);
      const radiusFraction = gammaLUT[Math.round(brightness)];
      if (radiusFraction < minRadiusFraction) continue;

      const radius = radiusFraction * maxRadius;
      const cx = cellX + dotSpacing / 2;
      const cy = cellY + dotSpacing / 2;
      const color = colorMode && satRGB
        ? rgbToHex(...satRGB.average(cellX, cellY, dotSpacing, dotSpacing))
        : dotColor;

      elements.push(`  <circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${radius.toFixed(2)}" fill="${color}" />`);
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}">
  <rect width="100%" height="100%" fill="${backgroundColor}" />
  <g>
${elements.join("\n")}
  </g>
</svg>`;
}
