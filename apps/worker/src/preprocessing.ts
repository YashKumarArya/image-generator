import sharp from "sharp";

export interface PreprocessResult {
  /** Raw grayscale pixel data — one byte per pixel, 0 (black) to 255 (white) */
  pixelData: Buffer;
  /** Raw RGB pixel data — 3 bytes per pixel (R, G, B). Only present when extractColor=true */
  rgbData?: Buffer;
  /** Pixel width after resize */
  width: number;
  /** Pixel height after resize */
  height: number;
}

export interface PreprocessOptions {
  /** Maximum dimension (width or height). Image is scaled to fit inside. Default 2000 */
  maxDimension?: number;
  /** Contrast multiplier. 1.0 = unchanged, >1 = more contrast. Default 1.2 */
  contrast?: number;
  /** Brightness multiplier. 1.0 = unchanged, >1 = brighter. Default 1.0 */
  brightness?: number;
  /** Whether to auto-normalise brightness range. Default true */
  normalise?: boolean;
  /** Sharpen sigma. 0 = no sharpen. Default 1.0 */
  sharpenSigma?: number;
  /** Whether to extract RGB data in addition to grayscale. Default false */
  extractColor?: boolean;
}

/**
 * Preprocesses an image for the rendering engine.
 *
 * 1. Resize to fit within maxDimension
 * 2. (Optional) Extract colour channel data before greyscale conversion
 * 3. Convert to grayscale
 * 4. Normalise brightness (optional)
 * 5. Adjust contrast via linear transform
 * 6. Adjust brightness
 * 7. Sharpen
 * 8. Extract raw pixel buffer
 */
export async function preprocessImage(
  input: Buffer,
  options: PreprocessOptions = {},
): Promise<PreprocessResult> {
  const {
    maxDimension = 2000,
    contrast = 1.2,
    brightness = 1.0,
    normalise = true,
    sharpenSigma = 1.0,
    extractColor = false,
  } = options;

  // ── Resize first (shared between greyscale and colour paths) ──────
  const resized = sharp(input).resize(maxDimension, maxDimension, {
    fit: "inside",
    withoutEnlargement: true,
  });

  // ── Colour channel extraction (before greyscale conversion) ───────
  let rgbData: Buffer | undefined;
  if (extractColor) {
    // Clone the resized pipeline and extract an enhanced RGB buffer.
    // Apply brightness and contrast to RGB too so colour and greyscale
    // data are consistent — prevents depth/colour mismatch.
    let colorPipeline = resized.clone()
      .modulate({ saturation: 1.15 })  // Slightly boost saturation for richer colours
      .removeAlpha();

    // Match the same brightness/contrast applied to the greyscale path
    if (contrast !== 1.0) {
      const a = contrast;
      const b = -(128 * a - 128);
      colorPipeline = colorPipeline.linear(a, b);
    }
    if (brightness !== 1.0) {
      colorPipeline = colorPipeline.modulate({ brightness });
    }

    const colorResult = await colorPipeline.raw().toBuffer({ resolveWithObject: true });
    rgbData = colorResult.data;
  }

  // ── Greyscale path ────────────────────────────────────────────────
  let pipeline = resized.clone().grayscale();

  // Auto-normalise — stretches luminance to full 0–255 range
  if (normalise) {
    pipeline = pipeline.normalise();
  }

  // Contrast: output = a * input + b  where a = contrast, b = -(128*a - 128)
  if (contrast !== 1.0) {
    const a = contrast;
    const b = -(128 * a - 128);
    pipeline = pipeline.linear(a, b);
  }

  // Brightness
  if (brightness !== 1.0) {
    pipeline = pipeline.modulate({ brightness });
  }

  // Sharpen
  if (sharpenSigma > 0) {
    pipeline = pipeline.sharpen({ sigma: sharpenSigma });
  }

  // Extract raw grayscale buffer
  const { data, info } = await pipeline
    .raw()
    .toBuffer({ resolveWithObject: true });

  return {
    pixelData: data,
    rgbData,
    width: info.width,
    height: info.height,
  };
}
