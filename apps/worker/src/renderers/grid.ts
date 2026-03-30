import { createCanvas } from "@napi-rs/canvas";
import {
  IntegralImage,
  IntegralImageRGB,
  buildSigmoidLUT,
  hexToRgb,
  rgbToHsl,
  hslToRgb,
} from "./utils.js";

export interface PaletteEntry {
  /** Hex colour e.g. "#a3c1d4" */
  color: string;
  /** Number of cells using this colour */
  count: number;
}

export interface GridRenderResult {
  buffer: Buffer;
  /** Paint-by-numbers companion image (colored grid + numbered grid + legend) */
  paintByNumbersBuffer: Buffer;
  /** Top unique colours used in the grid, sorted by frequency descending */
  palette: PaletteEntry[];
}

/** Maximum number of palette colours to return */
const MAX_PALETTE = 32;

export interface GridRenderOptions {
  /** Size of each grid cell in pixels. Default 10 */
  gridSize?: number;
  /** Background colour (hex). Default "#ffffff" */
  backgroundColor?: string;
  /** Fill colour (hex, used when colorMode=false). Default "#000000" */
  fillColor?: string;
  /** Tone-curve intensity — sigmoid S-curve for depth.
   *  1 = gentle, 5 = default, 10 = extreme. */
  intensity?: number;
  /** Use original image colours. Default true */
  colorMode?: boolean;
  /** RGB pixel data (3 bytes/pixel). Required when colorMode=true */
  rgbData?: Buffer;
  /** Width of the grid lines in pixels. 0 = no lines. Default 1 */
  lineWidth?: number;
  /** Colour of the grid lines (hex). Default "#2a2a2a" */
  lineColor?: string;
  /** Super-sampling scale factor. 2 = render at 2× resolution for
   *  sharper output. Default 2 */
  scale?: number;
  /** Refine palette: reduce to 8–12 perceptually grouped colors,
   *  merge shadows, boost contrast, produce cleaner visual blocks. */
  refined?: boolean;
}

// ── Pre-computed depth modulation tables ──────────────────────────
// Instead of calling rgbToHsl / hslToRgb per cell, we pre-compute
// the lightness scale, saturation multiplier, and cool-shadow params
// for each of the 256 quantised darkness levels.

interface DepthLUT {
  /** Lightness multiplier: 1.0 (no shadow) → 0.15 (deep shadow) */
  lightScale: Float64Array; // [256]
  /** Saturation multiplier: boosted midtones, desaturated deep shadows */
  satScale: Float64Array;   // [256]
  /** Cool-shadow red/green attenuation and blue additive boost */
  coolR: Float64Array;      // [256]  multiply factor for R
  coolG: Float64Array;      // [256]  multiply factor for G
  coolB: Float64Array;      // [256]  additive offset for B
}

function buildDepthLUT(): DepthLUT {
  const lightScale = new Float64Array(256);
  const satScale   = new Float64Array(256);
  const coolR      = new Float64Array(256);
  const coolG      = new Float64Array(256);
  const coolB      = new Float64Array(256);

  for (let i = 0; i < 256; i++) {
    const d = i / 255; // normalised darkness [0,1]

    // 1. Lightness: darkness=0 → 100%, darkness=1 → 15%
    lightScale[i] = 1 - d * 0.85;

    // 2. Saturation: midtone boost via sine, deep-shadow desaturation
    let s = 1 + 0.2 * Math.sin(d * Math.PI * 0.9);
    if (d > 0.7) {
      s *= 1 - ((d - 0.7) / 0.3) * 0.3;
    }
    satScale[i] = s;

    // 3. Cool shadows (blue tint for darkness > 0.3)
    if (d > 0.3) {
      const cool = (d - 0.3) * 0.07;
      coolR[i] = 1 - cool;
      coolG[i] = 1 - cool * 0.5;
      coolB[i] = cool * 25;
    } else {
      coolR[i] = 1;
      coolG[i] = 1;
      coolB[i] = 0;
    }
  }

  return { lightScale, satScale, coolR, coolG, coolB };
}

// Singleton — computed once per process
const DEPTH_LUT = buildDepthLUT();

// ── Palette extraction — exact colours with cluster deduplication ─
// Minimum squared Euclidean distance in RGB space for two colours to
// be considered "distinct".  ~20 per channel → threshold² = 20²×3 = 1200.
const COLOR_DIST_SQ = 1200;

/**
 * Sample the centre pixel of every grid cell from the finished canvas,
 * collect exact RGB hex values, then merge visually-near-identical
 * colours so the palette only contains meaningfully distinct entries.
 *
 * The representative colour for each cluster is the most-frequently
 * occurring exact hex — so every palette entry is a real colour that
 * actually exists in the rendered image.
 */
function extractPalette(
  pixels: Uint8ClampedArray,
  canvasWidth: number,
  canvasHeight: number,
  cellSize: number,
  maxColors: number,
): PaletteEntry[] {
  const cols = Math.ceil(canvasWidth / cellSize);
  const rows = Math.ceil(canvasHeight / cellSize);

  // Pass 1: count exact colours by sampling cell centres
  const exactCounts = new Map<number, number>(); // packed RGB → count

  for (let row = 0; row < rows; row++) {
    const cy = Math.min(row * cellSize + (cellSize >> 1), canvasHeight - 1);
    for (let col = 0; col < cols; col++) {
      const cx = Math.min(col * cellSize + (cellSize >> 1), canvasWidth - 1);
      const idx = (cy * canvasWidth + cx) * 4;
      const key = (pixels[idx] << 16) | (pixels[idx + 1] << 8) | pixels[idx + 2];
      exactCounts.set(key, (exactCounts.get(key) ?? 0) + 1);
    }
  }

  // Sort by descending frequency
  const sorted = Array.from(exactCounts.entries())
    .map(([rgb, count]) => ({ r: (rgb >> 16) & 0xff, g: (rgb >> 8) & 0xff, b: rgb & 0xff, count }))
    .sort((a, b) => b.count - a.count);

  // Pass 2: greedy cluster merge — walk frequency-sorted list and skip
  // any colour that is too close to an already-accepted colour.
  const accepted: { r: number; g: number; b: number; count: number }[] = [];

  for (const entry of sorted) {
    let merged = false;
    for (const rep of accepted) {
      const dr = entry.r - rep.r;
      const dg = entry.g - rep.g;
      const db = entry.b - rep.b;
      if (dr * dr + dg * dg + db * db < COLOR_DIST_SQ) {
        rep.count += entry.count;  // absorb count into representative
        merged = true;
        break;
      }
    }
    if (!merged) {
      accepted.push({ ...entry });
      if (accepted.length >= maxColors) break;
    }
  }

  return accepted.map(({ r, g, b, count }) => ({
    color: `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`,
    count,
  }));
}

// ── Paint-by-numbers constants ───────────────────────────────────
const PBN_GAP = 24;            // gap between colored grid and number grid
const LEGEND_ROW_HEIGHT = 44;  // height of each legend row
const LEGEND_SWATCH = 28;      // swatch square size
const LEGEND_PAD_X = 20;       // horizontal padding
const LEGEND_GAP = 28;         // gap between grids and legend
const LEGEND_COLS = 8;         // max items per legend row

// ── Perceptual palette refinement ────────────────────────────────
const REFINED_MAX = 12;
const REFINED_MIN = 8;

type ColorGroup = "dark" | "light" | "skin" | "accent";

interface RGBColor {
  r: number; g: number; b: number;
}

function classifyColor(r: number, g: number, b: number): ColorGroup {
  const [h, s, l] = rgbToHsl(r, g, b);
  const hDeg = h * 360;

  // Dark tones: very low lightness
  if (l < 0.18) return "dark";
  // Light tones: very high lightness
  if (l > 0.82) return "light";
  // Skin tones: warm hue range with moderate saturation & lightness
  if (hDeg >= 5 && hDeg <= 45 && s >= 0.15 && s <= 0.75 && l >= 0.2 && l <= 0.8) return "skin";
  // Slightly broader warm range for lighter skin
  if (hDeg >= 20 && hDeg <= 50 && s >= 0.1 && l >= 0.55 && l <= 0.85) return "skin";
  // Default: accent
  return "accent";
}

/** Target color-count budget per group */
const GROUP_BUDGET: Record<ColorGroup, number> = {
  skin: 3,
  dark: 2,
  light: 2,
  accent: 3,
};

/**
 * Reduce a full palette (up to 32 entries) down to 8–12 perceptually
 * distinct colors:
 *  - Classify each color by group (dark / light / skin / accent)
 *  - Within each group, greedily cluster to the group's budget
 *  - Merge near-black values aggressively
 *  - Keep the most-frequent representative from each cluster
 */
function refinePalette(rawPalette: PaletteEntry[]): PaletteEntry[] {
  // Parse to RGB
  const entries = rawPalette.map(p => {
    const [r, g, b] = hexToRgb(p.color);
    return { r, g, b, count: p.count, group: classifyColor(r, g, b) };
  });

  // Group by classification
  const groups: Record<ColorGroup, typeof entries> = {
    dark: [], light: [], skin: [], accent: [],
  };
  for (const e of entries) groups[e.group].push(e);

  // Sort each group by count descending
  for (const g of Object.values(groups)) g.sort((a, b) => b.count - a.count);

  const refined: PaletteEntry[] = [];

  // For each group, greedily pick representatives with distance threshold
  for (const [group, budget] of Object.entries(GROUP_BUDGET) as [ColorGroup, number][]) {
    const members = groups[group];
    if (!members.length) continue;

    // Aggressive merge distance for darks (near-black), gentler for others
    const distSq = group === "dark" ? 4000 : group === "light" ? 3000 : 2000;
    const accepted: { r: number; g: number; b: number; count: number }[] = [];

    for (const entry of members) {
      let merged = false;
      for (const rep of accepted) {
        const dr = entry.r - rep.r;
        const dg = entry.g - rep.g;
        const db = entry.b - rep.b;
        if (dr * dr + dg * dg + db * db < distSq) {
          rep.count += entry.count;
          merged = true;
          break;
        }
      }
      if (!merged) {
        accepted.push({ ...entry });
        if (accepted.length >= budget) break;
      }
    }

    for (const { r, g, b, count } of accepted) {
      refined.push({
        color: `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`,
        count,
      });
    }
  }

  // Sort final refined palette by count descending
  refined.sort((a, b) => b.count - a.count);

  // Ensure we're within budget
  if (refined.length > REFINED_MAX) return refined.slice(0, REFINED_MAX);
  return refined;
}

/**
 * Re-render the grid canvas, snapping each cell to its nearest refined
 * palette colour.  Produces cleaner, flatter visual blocks.
 */
function rerenderWithRefinedPalette(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  pixels: Uint8ClampedArray,
  canvasWidth: number,
  canvasHeight: number,
  cellPx: number,
  palette: PaletteEntry[],
  lineWidth: number,
  lineColor: string,
): void {
  const cols = Math.ceil(canvasWidth / cellPx);
  const rows = Math.ceil(canvasHeight / cellPx);
  const palRGB = palette.map(p => hexToRgb(p.color));

  // Re-fill each cell with its nearest refined palette colour
  for (let row = 0; row < rows; row++) {
    const cy = Math.min(row * cellPx + (cellPx >> 1), canvasHeight - 1);
    for (let col = 0; col < cols; col++) {
      const cx = Math.min(col * cellPx + (cellPx >> 1), canvasWidth - 1);
      const idx = (cy * canvasWidth + cx) * 4;
      const r = pixels[idx], g = pixels[idx + 1], b = pixels[idx + 2];

      let bestDist = Infinity, bestIdx = 0;
      for (let i = 0; i < palRGB.length; i++) {
        const [pr, pg, pb] = palRGB[i];
        const dr = r - pr, dg = g - pg, db = b - pb;
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) { bestDist = dist; bestIdx = i; }
      }

      ctx.fillStyle = palette[bestIdx].color;
      ctx.fillRect(col * cellPx, row * cellPx, cellPx, cellPx);
    }
  }

  // Re-draw grid lines
  if (lineWidth > 0) {
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    const halfPx = lineWidth % 2 === 1 ? 0.5 : 0;
    for (let c = 0; c <= cols; c++) {
      const x = c * cellPx + halfPx;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvasHeight);
    }
    for (let r = 0; r <= rows; r++) {
      const y = r * cellPx + halfPx;
      ctx.moveTo(0, y);
      ctx.lineTo(canvasWidth, y);
    }
    ctx.stroke();
  }
}

/**
 * For every cell, find the closest palette entry index.
 * Returns [row][col] → palette index (1-based for display).
 */
function buildNumberMap(
  pixels: Uint8ClampedArray,
  canvasWidth: number,
  canvasHeight: number,
  cellSize: number,
  palette: PaletteEntry[],
): number[][] {
  const cols = Math.ceil(canvasWidth / cellSize);
  const rows = Math.ceil(canvasHeight / cellSize);
  const palRGB = palette.map((p) => hexToRgb(p.color));
  const map: number[][] = [];

  for (let row = 0; row < rows; row++) {
    const cy = Math.min(row * cellSize + (cellSize >> 1), canvasHeight - 1);
    const rowMap: number[] = [];
    for (let col = 0; col < cols; col++) {
      const cx = Math.min(col * cellSize + (cellSize >> 1), canvasWidth - 1);
      const idx = (cy * canvasWidth + cx) * 4;
      const r = pixels[idx], g = pixels[idx + 1], b = pixels[idx + 2];
      let bestDist = Infinity, bestIdx = 0;
      for (let i = 0; i < palRGB.length; i++) {
        const [pr, pg, pb] = palRGB[i];
        const dr = r - pr, dg = g - pg, db = b - pb;
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) { bestDist = dist; bestIdx = i; }
      }
      rowMap.push(bestIdx + 1);
    }
    map.push(rowMap);
  }
  return map;
}

/**
 * Render the paint-by-numbers companion image:
 *   ┌─────────────┐  gap  ┌─────────────┐
 *   │ Colored Grid │       │ Number Grid  │
 *   └─────────────┘       └─────────────┘
 *   ┌────────────────────────────────────┐
 *   │           Color Legend             │
 *   └────────────────────────────────────┘
 */
function renderPaintByNumbers(
  coloredImageData: { data: Uint8ClampedArray; width: number; height: number },
  canvasWidth: number,
  canvasHeight: number,
  cellPx: number,
  palette: PaletteEntry[],
  scaledLineWidth: number,
  lineColor: string,
  backgroundColor: string,
): Buffer {
  const cols = Math.ceil(canvasWidth / cellPx);
  const rows = Math.ceil(canvasHeight / cellPx);
  const numberMap = buildNumberMap(
    coloredImageData.data, canvasWidth, canvasHeight, cellPx, palette,
  );

  const legendCols = Math.min(palette.length, LEGEND_COLS);
  const legendRows = Math.ceil(palette.length / LEGEND_COLS);
  const legendHeight = LEGEND_GAP + 24 + legendRows * LEGEND_ROW_HEIGHT + 16;

  const totalWidth = canvasWidth + PBN_GAP + canvasWidth;
  const totalHeight = canvasHeight + legendHeight;

  const pbnCanvas = createCanvas(totalWidth, totalHeight);
  const pbnCtx = pbnCanvas.getContext("2d");
  pbnCtx.imageSmoothingEnabled = false;
  (pbnCtx as any).antialias = "none";

  // White background
  pbnCtx.fillStyle = "#ffffff";
  pbnCtx.fillRect(0, 0, totalWidth, totalHeight);

  // ── Left: colored grid (copy pixel data) ────────────────────────
  const srcImgData = pbnCtx.createImageData(canvasWidth, canvasHeight);
  srcImgData.data.set(coloredImageData.data);
  pbnCtx.putImageData(srcImgData, 0, 0);

  // ── Right: empty numbered grid ──────────────────────────────────
  const ox = canvasWidth + PBN_GAP; // offset-x for the number grid

  // Fill background for number grid
  pbnCtx.fillStyle = backgroundColor;
  pbnCtx.fillRect(ox, 0, canvasWidth, canvasHeight);

  // Grid lines
  if (scaledLineWidth > 0) {
    pbnCtx.strokeStyle = lineColor;
    pbnCtx.lineWidth = scaledLineWidth;
    pbnCtx.beginPath();
    const halfPx = scaledLineWidth % 2 === 1 ? 0.5 : 0;
    for (let c = 0; c <= cols; c++) {
      const x = ox + c * cellPx + halfPx;
      pbnCtx.moveTo(x, 0);
      pbnCtx.lineTo(x, canvasHeight);
    }
    for (let r = 0; r <= rows; r++) {
      const y = r * cellPx + halfPx;
      pbnCtx.moveTo(ox, y);
      pbnCtx.lineTo(ox + canvasWidth, y);
    }
    pbnCtx.stroke();
  }

  // Numbers in each cell
  const fontSize = Math.max(7, Math.min(cellPx * 0.5, 22));
  pbnCtx.fillStyle = "#444444";
  pbnCtx.font = `bold ${fontSize}px monospace`;
  pbnCtx.textAlign = "center";
  pbnCtx.textBaseline = "middle";

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const num = numberMap[row][col];
      const cx = ox + col * cellPx + cellPx / 2;
      const cy = row * cellPx + cellPx / 2;
      pbnCtx.fillText(String(num), cx, cy);
    }
  }

  // ── Bottom: colour legend ───────────────────────────────────────
  const legendY = canvasHeight + LEGEND_GAP;

  // Title
  pbnCtx.fillStyle = "#111111";
  pbnCtx.font = "bold 18px sans-serif";
  pbnCtx.textAlign = "left";
  pbnCtx.textBaseline = "top";
  pbnCtx.fillText("Color Key", LEGEND_PAD_X, legendY);

  const itemStartY = legendY + 28;
  const itemWidth = Math.floor((totalWidth - LEGEND_PAD_X * 2) / legendCols);

  for (let i = 0; i < palette.length; i++) {
    const lCol = i % LEGEND_COLS;
    const lRow = Math.floor(i / LEGEND_COLS);
    const x = LEGEND_PAD_X + lCol * itemWidth;
    const y = itemStartY + lRow * LEGEND_ROW_HEIGHT;

    // Swatch
    pbnCtx.fillStyle = palette[i].color;
    pbnCtx.fillRect(x, y + 4, LEGEND_SWATCH, LEGEND_SWATCH);
    pbnCtx.strokeStyle = "#999999";
    pbnCtx.lineWidth = 1;
    pbnCtx.strokeRect(x, y + 4, LEGEND_SWATCH, LEGEND_SWATCH);

    // Number + hex
    pbnCtx.fillStyle = "#222222";
    pbnCtx.font = "bold 14px monospace";
    pbnCtx.textAlign = "left";
    pbnCtx.textBaseline = "middle";
    pbnCtx.fillText(
      `${i + 1}  ${palette[i].color}`,
      x + LEGEND_SWATCH + 8,
      y + 4 + LEGEND_SWATCH / 2,
    );
  }

  return pbnCanvas.toBuffer("image/png") as Buffer;
}

/**
 * Renders a pixel image as a colour-filled grid separated by visible lines.
 *
 * The output looks like graph paper where every cell is filled with the
 * average colour from the corresponding region of the source image.
 * Depth, shadows and highlights are conveyed through colour-theory-aware
 * shading in HSL space.
 *
 * Grid lines are drawn *on top* of the filled cells, creating the
 * "intersection of lines" look.
 */
export function renderGrid(
  pixelData: Buffer,
  width: number,
  height: number,
  options: GridRenderOptions = {},
): GridRenderResult {
  const {
    gridSize = 10,
    backgroundColor = "#ffffff",
    fillColor = "#000000",
    intensity = 5,
    colorMode = true,
    rgbData,
    lineWidth = 1,
    lineColor = "#2a2a2a",
    scale = 2,
    refined = false,
  } = options;

  const cols = Math.ceil(width / gridSize);
  const rows = Math.ceil(height / gridSize);

  // Scaled cell size — the canvas is rendered at `scale`× resolution
  // for a sharper final image while keeping the same grid structure.
  const cellPx = gridSize * scale;
  const canvasWidth = cols * cellPx;
  const canvasHeight = rows * cellPx;

  // Pre-compute integral images for O(1) per-cell lookups
  const sat = new IntegralImage(pixelData, width, height);
  const satRGB =
    colorMode && rgbData
      ? new IntegralImageRGB(rgbData, width, height)
      : null;
  const toneLUT = buildSigmoidLUT(intensity);

  // Pre-parse fallback colours
  const [bgR, bgG, bgB] = hexToRgb(backgroundColor);
  const [fR, fG, fB] = hexToRgb(fillColor);

  const canvas = createCanvas(canvasWidth, canvasHeight);
  const ctx = canvas.getContext("2d");

  // Disable anti-aliasing — ensures small cells render as sharp squares,
  // not blurred dots.  Also prevents sub-pixel bleed on grid lines.
  ctx.imageSmoothingEnabled = false;
  (ctx as any).antialias = "none"; // @napi-rs/canvas specific

  // Fill background
  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Grab depth-LUT references for the hot loop
  const { lightScale, satScale, coolR, coolG, coolB } = DEPTH_LUT;

  // ── Step 1: Fill each cell ──────────────────────────────────────
  for (let row = 0; row < rows; row++) {
    const srcY = row * gridSize;
    const cellH = Math.min(gridSize, height - srcY);

    for (let col = 0; col < cols; col++) {
      const srcX = col * gridSize;
      const cellW = Math.min(gridSize, width - srcX);

      const brightness = sat.average(srcX, srcY, cellW, cellH);
      // darkness: 0-255 quantised index into tone & depth LUTs
      const darkF = toneLUT[(brightness + 0.5) | 0]; // fast round
      const darkIdx = (darkF * 255 + 0.5) | 0;      // quantise to 0-255

      let r: number, g: number, b: number;

      if (satRGB) {
        // ── Colour-theory shading (HSL-based, LUT-accelerated) ──
        const [cr, cg, cb] = satRGB.average(srcX, srcY, cellW, cellH);
        let [h, s, l] = rgbToHsl(cr, cg, cb);

        l *= lightScale[darkIdx];
        s = Math.min(1, s * satScale[darkIdx]);

        const [outR, outG, outB] = hslToRgb(h, s, l);

        // Apply cool-shadow tint
        r = outR * coolR[darkIdx];
        g = outG * coolG[darkIdx];
        b = Math.min(255, outB + coolB[darkIdx]);
      } else {
        // ── Single-colour lerp (bg → fill) ──
        r = bgR + (fR - bgR) * darkF;
        g = bgG + (fG - bgG) * darkF;
        b = bgB + (fB - bgB) * darkF;
      }

      const rr = (r + 0.5) | 0, gg = (g + 0.5) | 0, bb = (b + 0.5) | 0;
      ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
      ctx.fillRect(col * cellPx, row * cellPx, cellPx, cellPx);
    }
  }

  // ── Step 2: Draw grid lines (single batched path) ───────────────
  const scaledLineWidth = lineWidth * scale;
  if (scaledLineWidth > 0) {
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = scaledLineWidth;
    ctx.beginPath();

    // Offset by 0.5 for odd lineWidths to snap to pixel grid and
    // avoid sub-pixel anti-aliasing blur that makes lines look soft/round.
    const halfPx = scaledLineWidth % 2 === 1 ? 0.5 : 0;

    // Vertical lines
    for (let c = 0; c <= cols; c++) {
      const x = c * cellPx + halfPx;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvasHeight);
    }

    // Horizontal lines
    for (let r = 0; r <= rows; r++) {
      const y = r * cellPx + halfPx;
      ctx.moveTo(0, y);
      ctx.lineTo(canvasWidth, y);
    }

    ctx.stroke(); // single draw call for entire grid
  }

  // ── Build palette from final rendered image ─────────────────────
  // Sample the centre pixel of every cell, collect exact hex values,
  // then cluster-merge near-identical colours.
  let imageData = ctx.getImageData(0, 0, canvasWidth, canvasHeight);
  let palette = extractPalette(imageData.data, canvasWidth, canvasHeight, cellPx, MAX_PALETTE);

  // ── Optional: Refine palette (8–12 perceptual colors) ───────────
  if (refined) {
    palette = refinePalette(palette);
    // Re-render every cell snapped to the refined palette
    rerenderWithRefinedPalette(
      ctx, imageData.data, canvasWidth, canvasHeight,
      cellPx, palette, scaledLineWidth, lineColor,
    );
    // Re-read the canvas after re-render
    imageData = ctx.getImageData(0, 0, canvasWidth, canvasHeight);
    // Recount with the refined palette (counts update to match re-rendered cells)
    palette = extractPalette(imageData.data, canvasWidth, canvasHeight, cellPx, REFINED_MAX);
    console.log(`   🎯 Refined palette: ${palette.length} colours`);
  }

  // ── Render paint-by-numbers companion ───────────────────────────
  const coloredBuffer = canvas.toBuffer("image/png");
  const paintByNumbersBuffer = renderPaintByNumbers(
    imageData,
    canvasWidth,
    canvasHeight,
    cellPx,
    palette,
    scaledLineWidth,
    lineColor,
    backgroundColor,
  );

  return { buffer: coloredBuffer, paintByNumbersBuffer, palette };
}

/**
 * Renders the same grid as an SVG string (scalable, no raster).
 */
export function renderGridSVG(
  pixelData: Buffer,
  width: number,
  height: number,
  options: GridRenderOptions = {},
): string {
  const {
    gridSize = 10,
    backgroundColor = "#ffffff",
    fillColor = "#000000",
    intensity = 5,
    colorMode = true,
    rgbData,
    lineWidth = 1,
    lineColor = "#2a2a2a",
  } = options;

  const cols = Math.ceil(width / gridSize);
  const rows = Math.ceil(height / gridSize);
  const svgWidth = cols * gridSize;
  const svgHeight = rows * gridSize;

  const sat = new IntegralImage(pixelData, width, height);
  const satRGB =
    colorMode && rgbData
      ? new IntegralImageRGB(rgbData, width, height)
      : null;
  const toneLUT = buildSigmoidLUT(intensity);

  const [bgR, bgG, bgB] = hexToRgb(backgroundColor);
  const [fR, fG, fB] = hexToRgb(fillColor);

  const { lightScale, satScale, coolR, coolG, coolB } = DEPTH_LUT;
  const elements: string[] = [];

  // ── Cell fills ────────────────────────────────────────────────
  for (let row = 0; row < rows; row++) {
    const srcY = row * gridSize;
    const cellH = Math.min(gridSize, height - srcY);

    for (let col = 0; col < cols; col++) {
      const srcX = col * gridSize;
      const cellW = Math.min(gridSize, width - srcX);

      const brightness = sat.average(srcX, srcY, cellW, cellH);
      const darkF = toneLUT[(brightness + 0.5) | 0];
      const darkIdx = (darkF * 255 + 0.5) | 0;

      let r: number, g: number, b: number;
      if (satRGB) {
        const [cr, cg, cb] = satRGB.average(srcX, srcY, cellW, cellH);
        let [h, s, l] = rgbToHsl(cr, cg, cb);
        l *= lightScale[darkIdx];
        s = Math.min(1, s * satScale[darkIdx]);
        const [outR, outG, outB] = hslToRgb(h, s, l);
        r = outR * coolR[darkIdx];
        g = outG * coolG[darkIdx];
        b = Math.min(255, outB + coolB[darkIdx]);
      } else {
        r = bgR + (fR - bgR) * darkF;
        g = bgG + (fG - bgG) * darkF;
        b = bgB + (fB - bgB) * darkF;
      }

      const color = `rgb(${(r + 0.5) | 0},${(g + 0.5) | 0},${(b + 0.5) | 0})`;
      elements.push(
        `  <rect x="${srcX}" y="${srcY}" width="${gridSize}" height="${gridSize}" fill="${color}" />`,
      );
    }
  }

  // ── Grid lines ────────────────────────────────────────────────
  if (lineWidth > 0) {
    for (let c = 0; c <= cols; c++) {
      const x = c * gridSize;
      elements.push(
        `  <line x1="${x}" y1="0" x2="${x}" y2="${svgHeight}" stroke="${lineColor}" stroke-width="${lineWidth}" />`,
      );
    }
    for (let rr = 0; rr <= rows; rr++) {
      const y = rr * gridSize;
      elements.push(
        `  <line x1="0" y1="${y}" x2="${svgWidth}" y2="${y}" stroke="${lineColor}" stroke-width="${lineWidth}" />`,
      );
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
