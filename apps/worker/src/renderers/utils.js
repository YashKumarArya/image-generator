"use strict";
// ── Summed Area Table (Integral Image) ──────────────────────────────
// Allows O(1) average-brightness lookups for any rectangular region,
// instead of iterating every pixel in the cell (O(cellW × cellH)).
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntegralImageRGB = exports.IntegralImage = void 0;
exports.buildGammaLUT = buildGammaLUT;
exports.buildSigmoidLUT = buildSigmoidLUT;
exports.sampleBrightness = sampleBrightness;
exports.averageBrightness = averageBrightness;
exports.hexToRgb = hexToRgb;
exports.rgbToHex = rgbToHex;
exports.lerpColor = lerpColor;
exports.rgbToHsl = rgbToHsl;
exports.hslToRgb = hslToRgb;
var IntegralImage = /** @class */ (function () {
    function IntegralImage(pixelData, width, height) {
        this.w = width;
        this.h = height;
        var sat = new Float64Array((width + 1) * (height + 1)); // padded by 1 row/col
        var stride = width + 1;
        for (var y = 1; y <= height; y++) {
            var rowSum = 0;
            for (var x = 1; x <= width; x++) {
                rowSum += pixelData[(y - 1) * width + (x - 1)];
                sat[y * stride + x] = rowSum + sat[(y - 1) * stride + x];
            }
        }
        this.sat = sat;
    }
    /** O(1) average brightness of a rectangular region. */
    IntegralImage.prototype.average = function (startX, startY, cellW, cellH) {
        var x1 = Math.max(0, startX);
        var y1 = Math.max(0, startY);
        var x2 = Math.min(this.w, startX + cellW);
        var y2 = Math.min(this.h, startY + cellH);
        var area = (x2 - x1) * (y2 - y1);
        if (area <= 0)
            return 0;
        var stride = this.w + 1;
        var sum = this.sat[y2 * stride + x2] -
            this.sat[y1 * stride + x2] -
            this.sat[y2 * stride + x1] +
            this.sat[y1 * stride + x1];
        return sum / area;
    };
    return IntegralImage;
}());
exports.IntegralImage = IntegralImage;
// ── RGB Integral Image (for color mode) ─────────────────────────────
var IntegralImageRGB = /** @class */ (function () {
    function IntegralImageRGB(rgbData, width, height) {
        this.w = width;
        this.h = height;
        var size = (width + 1) * (height + 1);
        this.satR = new Float64Array(size);
        this.satG = new Float64Array(size);
        this.satB = new Float64Array(size);
        var stride = width + 1;
        for (var y = 1; y <= height; y++) {
            var rowR = 0, rowG = 0, rowB = 0;
            for (var x = 1; x <= width; x++) {
                var idx = ((y - 1) * width + (x - 1)) * 3;
                rowR += rgbData[idx];
                rowG += rgbData[idx + 1];
                rowB += rgbData[idx + 2];
                var pos = y * stride + x;
                var above = (y - 1) * stride + x;
                this.satR[pos] = rowR + this.satR[above];
                this.satG[pos] = rowG + this.satG[above];
                this.satB[pos] = rowB + this.satB[above];
            }
        }
    }
    /** O(1) average RGB of a rectangular region. Returns [r, g, b] each 0–255. */
    IntegralImageRGB.prototype.average = function (startX, startY, cellW, cellH) {
        var x1 = Math.max(0, startX);
        var y1 = Math.max(0, startY);
        var x2 = Math.min(this.w, startX + cellW);
        var y2 = Math.min(this.h, startY + cellH);
        var area = (x2 - x1) * (y2 - y1);
        if (area <= 0)
            return [0, 0, 0];
        var stride = this.w + 1;
        var a = y2 * stride + x2;
        var b = y1 * stride + x2;
        var c = y2 * stride + x1;
        var d = y1 * stride + x1;
        return [
            (this.satR[a] - this.satR[b] - this.satR[c] + this.satR[d]) / area,
            (this.satG[a] - this.satG[b] - this.satG[c] + this.satG[d]) / area,
            (this.satB[a] - this.satB[b] - this.satB[c] + this.satB[d]) / area,
        ];
    };
    return IntegralImageRGB;
}());
exports.IntegralImageRGB = IntegralImageRGB;
// ── Gamma Correction ────────────────────────────────────────────────
// Human vision is non-linear — a linear brightness-to-size mapping looks
// washed-out.  Applying gamma correction produces perceptually uniform results.
/** Build a 256-entry lookup table mapping brightness → size fraction [0,1]. */
function buildGammaLUT(gamma) {
    var lut = new Float64Array(256);
    for (var i = 0; i < 256; i++) {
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
function buildSigmoidLUT(intensity) {
    var lut = new Float64Array(256);
    // Map user-facing intensity (1–10) to sigmoid steepness k
    // k≈3 is gentle, k≈10 is punchy, k≈20 is extreme
    var k = intensity * 2;
    // Pre-compute the sigmoid range for normalisation
    // sigmoid(x) = 1 / (1 + e^(-k*(x-0.5)))
    var sigMin = 1 / (1 + Math.exp(-k * (0 - 0.5)));
    var sigMax = 1 / (1 + Math.exp(-k * (1 - 0.5)));
    var sigRange = sigMax - sigMin;
    for (var i = 0; i < 256; i++) {
        // Invert: dark pixels (low brightness) → high darkness value
        var x = 1 - i / 255;
        var sig = 1 / (1 + Math.exp(-k * (x - 0.5)));
        // Normalise so output spans full [0,1]
        lut[i] = (sig - sigMin) / sigRange;
    }
    return lut;
}
// ── Legacy helpers (kept for back-compat) ───────────────────────────
function sampleBrightness(pixelData, width, x, y) {
    var _a;
    return (_a = pixelData[y * width + x]) !== null && _a !== void 0 ? _a : 0;
}
function averageBrightness(pixelData, width, height, startX, startY, cellWidth, cellHeight) {
    var _a;
    var sum = 0;
    var count = 0;
    var endX = Math.min(startX + cellWidth, width);
    var endY = Math.min(startY + cellHeight, height);
    for (var y = startY; y < endY; y++) {
        for (var x = startX; x < endX; x++) {
            sum += (_a = pixelData[y * width + x]) !== null && _a !== void 0 ? _a : 0;
            count++;
        }
    }
    return count > 0 ? sum / count : 0;
}
// ── Utility: hex to rgb ─────────────────────────────────────────────
function hexToRgb(hex) {
    var h = hex.replace("#", "");
    return [
        parseInt(h.substring(0, 2), 16),
        parseInt(h.substring(2, 4), 16),
        parseInt(h.substring(4, 6), 16),
    ];
}
function rgbToHex(r, g, b) {
    return ("#" +
        [r, g, b].map(function (c) { return Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, "0"); }).join(""));
}
/**
 * Linearly interpolate between two hex colours.
 * t=0 → colorA, t=1 → colorB
 */
function lerpColor(colorA, colorB, t) {
    var _a = hexToRgb(colorA), r1 = _a[0], g1 = _a[1], b1 = _a[2];
    var _b = hexToRgb(colorB), r2 = _b[0], g2 = _b[1], b2 = _b[2];
    return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}
// ── HSL conversions (for colour-theory-aware shading) ───────────────
/**
 * Convert RGB (each 0–255) to HSL.
 * Returns [h (0–360), s (0–1), l (0–1)].
 */
function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    var max = Math.max(r, g, b);
    var min = Math.min(r, g, b);
    var l = (max + min) / 2;
    if (max === min)
        return [0, 0, l]; // achromatic
    var d = max - min;
    var s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    var h;
    if (max === r)
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g)
        h = ((b - r) / d + 2) / 6;
    else
        h = ((r - g) / d + 4) / 6;
    return [h * 360, s, l];
}
/**
 * Convert HSL back to RGB (each 0–255).
 * Input: h (0–360), s (0–1), l (0–1).
 */
function hslToRgb(h, s, l) {
    if (s === 0) {
        var v = Math.round(l * 255);
        return [v, v, v];
    }
    h /= 360;
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    var p = 2 * l - q;
    var hue2rgb = function (t) {
        if (t < 0)
            t += 1;
        if (t > 1)
            t -= 1;
        if (t < 1 / 6)
            return p + (q - p) * 6 * t;
        if (t < 1 / 2)
            return q;
        if (t < 2 / 3)
            return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    return [
        Math.round(hue2rgb(h + 1 / 3) * 255),
        Math.round(hue2rgb(h) * 255),
        Math.round(hue2rgb(h - 1 / 3) * 255),
    ];
}
