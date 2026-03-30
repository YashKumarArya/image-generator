// ── Summed Area Table (Integral Image) ──────────────────────────────
// Allows O(1) average-brightness lookups for any rectangular region,
// instead of iterating every pixel in the cell (O(cellW × cellH)).

export class IntegralImage {
  /** Summed-area table — Float64 to avoid overflow on large images */
  private sat: Float64Array;
  private w: number;
  private h: number;

  constructor(pixelData: Buffer, width: number, height: number) {
    this.w = width;
    this.h = height;
    const sat = new Float64Array((width + 1) * (height + 1)); // padded by 1 row/col
    const stride = width + 1;

    for (let y = 1; y <= height; y++) {
      let rowSum = 0;
      for (let x = 1; x <= width; x++) {
        rowSum += pixelData[(y - 1) * width + (x - 1)];
        sat[y * stride + x] = rowSum + sat[(y - 1) * stride + x];
      }
    }
    this.sat = sat;
  }

  /** O(1) average brightness of a rectangular region. */
  average(startX: number, startY: number, cellW: number, cellH: number): number {
    const x1 = Math.max(0, startX);
    const y1 = Math.max(0, startY);
    const x2 = Math.min(this.w, startX + cellW);
    const y2 = Math.min(this.h, startY + cellH);
    const area = (x2 - x1) * (y2 - y1);
    if (area <= 0) return 0;

    const stride = this.w + 1;
    const sum =
      this.sat[y2 * stride + x2] -
      this.sat[y1 * stride + x2] -
      this.sat[y2 * stride + x1] +
      this.sat[y1 * stride + x1];

    return sum / area;
  }
}

// ── RGB Integral Image (for color mode) ─────────────────────────────
export class IntegralImageRGB {
  private satR: Float64Array;
  private satG: Float64Array;
  private satB: Float64Array;
  private w: number;
  private h: number;

  constructor(rgbData: Buffer, width: number, height: number) {
    this.w = width;
    this.h = height;
    const size = (width + 1) * (height + 1);
    this.satR = new Float64Array(size);
    this.satG = new Float64Array(size);
    this.satB = new Float64Array(size);
    const stride = width + 1;

    for (let y = 1; y <= height; y++) {
      let rowR = 0, rowG = 0, rowB = 0;
      for (let x = 1; x <= width; x++) {
        const idx = ((y - 1) * width + (x - 1)) * 3;
        rowR += rgbData[idx];
        rowG += rgbData[idx + 1];
        rowB += rgbData[idx + 2];
        const pos = y * stride + x;
        const above = (y - 1) * stride + x;
        this.satR[pos] = rowR + this.satR[above];
        this.satG[pos] = rowG + this.satG[above];
        this.satB[pos] = rowB + this.satB[above];
      }
    }
  }

  /** O(1) average RGB of a rectangular region. Returns [r, g, b] each 0–255. */
  average(startX: number, startY: number, cellW: number, cellH: number): [number, number, number] {
    const x1 = Math.max(0, startX);
    const y1 = Math.max(0, startY);
    const x2 = Math.min(this.w, startX + cellW);
    const y2 = Math.min(this.h, startY + cellH);
    const area = (x2 - x1) * (y2 - y1);
    if (area <= 0) return [0, 0, 0];

    const stride = this.w + 1;
    const a = y2 * stride + x2;
    const b = y1 * stride + x2;
    const c = y2 * stride + x1;
    const d = y1 * stride + x1;

    return [
      (this.satR[a] - this.satR[b] - this.satR[c] + this.satR[d]) / area,
      (this.satG[a] - this.satG[b] - this.satG[c] + this.satG[d]) / area,
      (this.satB[a] - this.satB[b] - this.satB[c] + this.satB[d]) / area,
    ];
  }
}

// ── Gamma Correction ────────────────────────────────────────────────
// Human vision is non-linear — a linear brightness-to-size mapping looks
// washed-out.  Applying gamma correction produces perceptually uniform results.

/** Build a 256-entry lookup table mapping brightness → size fraction [0,1]. */
export function buildGammaLUT(gamma: number): Float64Array {
  const lut = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    // Normalise to [0,1], apply gamma, invert (dark → large)
    lut[i] = Math.pow(1 - i / 255, gamma);
  }
  return lut;
}

/**
 * Build a 256-entry sigmoid-based tone-mapping LUT.
 *
 * Unlike gamma (a simple power curve that crushes one end of the tonal range),
 * a sigmoid (S-curve) preserves detail in BOTH shadows and highlights while
 * expanding midtone contrast — ideal for pixel-art grids where uniform-sized
 * shapes rely entirely on colour shading to convey depth.
 *
 * @param intensity  Controls how punchy the S-curve is (1 = gentle, 5 = default, 10 = extreme)
 */
export function buildSigmoidLUT(intensity: number): Float64Array {
  const lut = new Float64Array(256);

  // Map user-facing intensity (1–10) to sigmoid steepness k
  // k≈3 is gentle, k≈10 is punchy, k≈20 is extreme
  const k = intensity * 2;

  // Pre-compute the sigmoid range for normalisation
  // sigmoid(x) = 1 / (1 + e^(-k*(x-0.5)))
  const sigMin = 1 / (1 + Math.exp(-k * (0 - 0.5)));
  const sigMax = 1 / (1 + Math.exp(-k * (1 - 0.5)));
  const sigRange = sigMax - sigMin;

  for (let i = 0; i < 256; i++) {
    // Invert: dark pixels (low brightness) → high darkness value
    const x = 1 - i / 255;
    const sig = 1 / (1 + Math.exp(-k * (x - 0.5)));
    // Normalise so output spans full [0,1]
    lut[i] = (sig - sigMin) / sigRange;
  }
  return lut;
}

// ── Legacy helpers (kept for back-compat) ───────────────────────────
export function sampleBrightness(
  pixelData: Buffer,
  width: number,
  x: number,
  y: number,
): number {
  return pixelData[y * width + x] ?? 0;
}

export function averageBrightness(
  pixelData: Buffer,
  width: number,
  height: number,
  startX: number,
  startY: number,
  cellWidth: number,
  cellHeight: number,
): number {
  let sum = 0;
  let count = 0;
  const endX = Math.min(startX + cellWidth, width);
  const endY = Math.min(startY + cellHeight, height);
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      sum += pixelData[y * width + x] ?? 0;
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

// ── Utility: hex to rgb ─────────────────────────────────────────────
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.substring(0, 2), 16),
    parseInt(h.substring(2, 4), 16),
    parseInt(h.substring(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b].map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, "0")).join("")
  );
}

/**
 * Linearly interpolate between two hex colours.
 * t=0 → colorA, t=1 → colorB
 */
export function lerpColor(colorA: string, colorB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(colorA);
  const [r2, g2, b2] = hexToRgb(colorB);
  return rgbToHex(
    r1 + (r2 - r1) * t,
    g1 + (g2 - g1) * t,
    b1 + (b2 - b1) * t,
  );
}

// ── HSL conversions (for colour-theory-aware shading) ───────────────

/**
 * Convert RGB (each 0–255) to HSL.
 * Returns [h (0–360), s (0–1), l (0–1)].
 */
export function rgbToHsl(
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) return [0, 0, l]; // achromatic

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;

  return [h * 360, s, l];
}

/**
 * Convert HSL back to RGB (each 0–255).
 * Input: h (0–360), s (0–1), l (0–1).
 */
export function hslToRgb(
  h: number,
  s: number,
  l: number,
): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }

  h /= 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;

  const hue2rgb = (t: number): number => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  return [
    Math.round(hue2rgb(h + 1 / 3) * 255),
    Math.round(hue2rgb(h) * 255),
    Math.round(hue2rgb(h - 1 / 3) * 255),
  ];
}
