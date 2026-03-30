"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderHalftone = renderHalftone;
exports.renderHalftoneSVG = renderHalftoneSVG;
var canvas_1 = require("@napi-rs/canvas");
var utils_js_1 = require("./utils.js");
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
function renderHalftone(pixelData, width, height, options) {
    if (options === void 0) { options = {}; }
    var _a = options.dotSpacing, dotSpacing = _a === void 0 ? 8 : _a, _b = options.maxRadius, maxRadius = _b === void 0 ? 4 : _b, _c = options.backgroundColor, backgroundColor = _c === void 0 ? "#ffffff" : _c, _d = options.dotColor, dotColor = _d === void 0 ? "#000000" : _d, _e = options.minRadiusFraction, minRadiusFraction = _e === void 0 ? 0.05 : _e, _f = options.gamma, gamma = _f === void 0 ? 1.8 : _f, _g = options.angle, angle = _g === void 0 ? 0 : _g, _h = options.shape, shape = _h === void 0 ? "circle" : _h, _j = options.colorMode, colorMode = _j === void 0 ? false : _j, rgbData = options.rgbData;
    var sat = new utils_js_1.IntegralImage(pixelData, width, height);
    var satRGB = colorMode && rgbData ? new utils_js_1.IntegralImageRGB(rgbData, width, height) : null;
    var gammaLUT = (0, utils_js_1.buildGammaLUT)(gamma);
    var canvas = (0, canvas_1.createCanvas)(width, height);
    var ctx = canvas.getContext("2d");
    // Fill background
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, width, height);
    if (!colorMode)
        ctx.fillStyle = dotColor;
    if (angle === 0) {
        // ── Non-rotated fast path ──────────────────────────────────────
        var cols = Math.ceil(width / dotSpacing);
        var rows = Math.ceil(height / dotSpacing);
        for (var row = 0; row < rows; row++) {
            for (var col = 0; col < cols; col++) {
                var cellX = col * dotSpacing;
                var cellY = row * dotSpacing;
                var brightness = sat.average(cellX, cellY, dotSpacing, dotSpacing);
                var radiusFraction = gammaLUT[Math.round(brightness)];
                if (radiusFraction < minRadiusFraction)
                    continue;
                var radius = radiusFraction * maxRadius;
                var cx = cellX + dotSpacing / 2;
                var cy = cellY + dotSpacing / 2;
                if (colorMode && satRGB) {
                    var _k = satRGB.average(cellX, cellY, dotSpacing, dotSpacing), r = _k[0], g = _k[1], b = _k[2];
                    ctx.fillStyle = (0, utils_js_1.rgbToHex)(r, g, b);
                }
                drawDot(ctx, shape, cx, cy, radius);
            }
        }
    }
    else {
        // ── Rotated halftone screen ────────────────────────────────────
        var rad = (angle * Math.PI) / 180;
        var cosA = Math.cos(rad);
        var sinA = Math.sin(rad);
        // We need to cover the entire image even when rotated.
        // Expand the iteration bounds to include all corners.
        var diagonal = Math.sqrt(width * width + height * height);
        var halfDiag = diagonal / 2;
        var imgCX = width / 2;
        var imgCY = height / 2;
        var startU = -halfDiag;
        var endU = halfDiag;
        var startV = -halfDiag;
        var endV = halfDiag;
        for (var v = startV; v < endV; v += dotSpacing) {
            for (var u = startU; u < endU; u += dotSpacing) {
                // Rotate from grid space to image space
                var cx = imgCX + u * cosA - v * sinA;
                var cy = imgCY + u * sinA + v * cosA;
                // Skip dots outside the image
                if (cx < -maxRadius || cx > width + maxRadius || cy < -maxRadius || cy > height + maxRadius)
                    continue;
                // Sample brightness at this position
                var sampleX = Math.round(cx - dotSpacing / 2);
                var sampleY = Math.round(cy - dotSpacing / 2);
                var brightness = sat.average(sampleX, sampleY, dotSpacing, dotSpacing);
                var radiusFraction = gammaLUT[Math.round(brightness)];
                if (radiusFraction < minRadiusFraction)
                    continue;
                var radius = radiusFraction * maxRadius;
                if (colorMode && satRGB) {
                    var _l = satRGB.average(sampleX, sampleY, dotSpacing, dotSpacing), r = _l[0], g = _l[1], b = _l[2];
                    ctx.fillStyle = (0, utils_js_1.rgbToHex)(r, g, b);
                }
                drawDot(ctx, shape, cx, cy, radius);
            }
        }
    }
    return canvas.toBuffer("image/png");
}
function drawDot(ctx, shape, cx, cy, radius) {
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
function renderHalftoneSVG(pixelData, width, height, options) {
    if (options === void 0) { options = {}; }
    var _a = options.dotSpacing, dotSpacing = _a === void 0 ? 8 : _a, _b = options.maxRadius, maxRadius = _b === void 0 ? 4 : _b, _c = options.backgroundColor, backgroundColor = _c === void 0 ? "#ffffff" : _c, _d = options.dotColor, dotColor = _d === void 0 ? "#000000" : _d, _e = options.minRadiusFraction, minRadiusFraction = _e === void 0 ? 0.05 : _e, _f = options.gamma, gamma = _f === void 0 ? 1.8 : _f, _g = options.colorMode, colorMode = _g === void 0 ? false : _g, rgbData = options.rgbData;
    var cols = Math.ceil(width / dotSpacing);
    var rows = Math.ceil(height / dotSpacing);
    var svgWidth = cols * dotSpacing;
    var svgHeight = rows * dotSpacing;
    var sat = new utils_js_1.IntegralImage(pixelData, width, height);
    var satRGB = colorMode && rgbData ? new utils_js_1.IntegralImageRGB(rgbData, width, height) : null;
    var gammaLUT = (0, utils_js_1.buildGammaLUT)(gamma);
    var elements = [];
    for (var row = 0; row < rows; row++) {
        for (var col = 0; col < cols; col++) {
            var cellX = col * dotSpacing;
            var cellY = row * dotSpacing;
            var brightness = sat.average(cellX, cellY, dotSpacing, dotSpacing);
            var radiusFraction = gammaLUT[Math.round(brightness)];
            if (radiusFraction < minRadiusFraction)
                continue;
            var radius = radiusFraction * maxRadius;
            var cx = cellX + dotSpacing / 2;
            var cy = cellY + dotSpacing / 2;
            var color = colorMode && satRGB
                ? utils_js_1.rgbToHex.apply(void 0, satRGB.average(cellX, cellY, dotSpacing, dotSpacing)) : dotColor;
            elements.push("  <circle cx=\"".concat(cx.toFixed(2), "\" cy=\"").concat(cy.toFixed(2), "\" r=\"").concat(radius.toFixed(2), "\" fill=\"").concat(color, "\" />"));
        }
    }
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"".concat(svgWidth, "\" height=\"").concat(svgHeight, "\" viewBox=\"0 0 ").concat(svgWidth, " ").concat(svgHeight, "\">\n  <rect width=\"100%\" height=\"100%\" fill=\"").concat(backgroundColor, "\" />\n  <g>\n").concat(elements.join("\n"), "\n  </g>\n</svg>");
}
