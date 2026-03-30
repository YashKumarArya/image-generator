"use strict";
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderGrid = renderGrid;
exports.renderGridSVG = renderGridSVG;
var canvas_1 = require("@napi-rs/canvas");
var utils_js_1 = require("./utils.js");
/** Maximum number of palette colours to return */
var MAX_PALETTE = 32;
function buildDepthLUT() {
    var lightScale = new Float64Array(256);
    var satScale = new Float64Array(256);
    var coolR = new Float64Array(256);
    var coolG = new Float64Array(256);
    var coolB = new Float64Array(256);
    for (var i = 0; i < 256; i++) {
        var d = i / 255; // normalised darkness [0,1]
        // 1. Lightness: darkness=0 → 100%, darkness=1 → 15%
        lightScale[i] = 1 - d * 0.85;
        // 2. Saturation: midtone boost via sine, deep-shadow desaturation
        var s = 1 + 0.2 * Math.sin(d * Math.PI * 0.9);
        if (d > 0.7) {
            s *= 1 - ((d - 0.7) / 0.3) * 0.3;
        }
        satScale[i] = s;
        // 3. Cool shadows (blue tint for darkness > 0.3)
        if (d > 0.3) {
            var cool = (d - 0.3) * 0.07;
            coolR[i] = 1 - cool;
            coolG[i] = 1 - cool * 0.5;
            coolB[i] = cool * 25;
        }
        else {
            coolR[i] = 1;
            coolG[i] = 1;
            coolB[i] = 0;
        }
    }
    return { lightScale: lightScale, satScale: satScale, coolR: coolR, coolG: coolG, coolB: coolB };
}
// Singleton — computed once per process
var DEPTH_LUT = buildDepthLUT();
// ── Palette extraction — exact colours with cluster deduplication ─
// Minimum squared Euclidean distance in RGB space for two colours to
// be considered "distinct".  ~20 per channel → threshold² = 20²×3 = 1200.
var COLOR_DIST_SQ = 1200;
/**
 * Sample the centre pixel of every grid cell from the finished canvas,
 * collect exact RGB hex values, then merge visually-near-identical
 * colours so the palette only contains meaningfully distinct entries.
 *
 * The representative colour for each cluster is the most-frequently
 * occurring exact hex — so every palette entry is a real colour that
 * actually exists in the rendered image.
 */
function extractPalette(pixels, canvasWidth, canvasHeight, cellSize, maxColors) {
    var _a;
    var cols = Math.ceil(canvasWidth / cellSize);
    var rows = Math.ceil(canvasHeight / cellSize);
    // Pass 1: count exact colours by sampling cell centres
    var exactCounts = new Map(); // packed RGB → count
    for (var row = 0; row < rows; row++) {
        var cy = Math.min(row * cellSize + (cellSize >> 1), canvasHeight - 1);
        for (var col = 0; col < cols; col++) {
            var cx = Math.min(col * cellSize + (cellSize >> 1), canvasWidth - 1);
            var idx = (cy * canvasWidth + cx) * 4;
            var key = (pixels[idx] << 16) | (pixels[idx + 1] << 8) | pixels[idx + 2];
            exactCounts.set(key, ((_a = exactCounts.get(key)) !== null && _a !== void 0 ? _a : 0) + 1);
        }
    }
    // Sort by descending frequency
    var sorted = Array.from(exactCounts.entries())
        .map(function (_a) {
        var rgb = _a[0], count = _a[1];
        return ({ r: (rgb >> 16) & 0xff, g: (rgb >> 8) & 0xff, b: rgb & 0xff, count: count });
    })
        .sort(function (a, b) { return b.count - a.count; });
    // Pass 2: greedy cluster merge — walk frequency-sorted list and skip
    // any colour that is too close to an already-accepted colour.
    var accepted = [];
    for (var _i = 0, sorted_1 = sorted; _i < sorted_1.length; _i++) {
        var entry = sorted_1[_i];
        var merged = false;
        for (var _b = 0, accepted_1 = accepted; _b < accepted_1.length; _b++) {
            var rep = accepted_1[_b];
            var dr = entry.r - rep.r;
            var dg = entry.g - rep.g;
            var db = entry.b - rep.b;
            if (dr * dr + dg * dg + db * db < COLOR_DIST_SQ) {
                rep.count += entry.count; // absorb count into representative
                merged = true;
                break;
            }
        }
        if (!merged) {
            accepted.push(__assign({}, entry));
            if (accepted.length >= maxColors)
                break;
        }
    }
    return accepted.map(function (_a) {
        var r = _a.r, g = _a.g, b = _a.b, count = _a.count;
        return ({
            color: "#".concat(((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)),
            count: count,
        });
    });
}
// ── Paint-by-numbers constants ───────────────────────────────────
var PBN_GAP = 24; // gap between colored grid and number grid
var LEGEND_ROW_HEIGHT = 44; // height of each legend row
var LEGEND_SWATCH = 28; // swatch square size
var LEGEND_PAD_X = 20; // horizontal padding
var LEGEND_GAP = 28; // gap between grids and legend
var LEGEND_COLS = 8; // max items per legend row
// ── Perceptual palette refinement ────────────────────────────────
var REFINED_MAX = 12;
var REFINED_MIN = 8;
function classifyColor(r, g, b) {
    var _a = (0, utils_js_1.rgbToHsl)(r, g, b), h = _a[0], s = _a[1], l = _a[2];
    var hDeg = h * 360;
    // Dark tones: very low lightness
    if (l < 0.18)
        return "dark";
    // Light tones: very high lightness
    if (l > 0.82)
        return "light";
    // Skin tones: warm hue range with moderate saturation & lightness
    if (hDeg >= 5 && hDeg <= 45 && s >= 0.15 && s <= 0.75 && l >= 0.2 && l <= 0.8)
        return "skin";
    // Slightly broader warm range for lighter skin
    if (hDeg >= 20 && hDeg <= 50 && s >= 0.1 && l >= 0.55 && l <= 0.85)
        return "skin";
    // Default: accent
    return "accent";
}
/** Target color-count budget per group */
var GROUP_BUDGET = {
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
function refinePalette(rawPalette) {
    // Parse to RGB
    var entries = rawPalette.map(function (p) {
        var _a = (0, utils_js_1.hexToRgb)(p.color), r = _a[0], g = _a[1], b = _a[2];
        return { r: r, g: g, b: b, count: p.count, group: classifyColor(r, g, b) };
    });
    // Group by classification
    var groups = {
        dark: [], light: [], skin: [], accent: [],
    };
    for (var _i = 0, entries_1 = entries; _i < entries_1.length; _i++) {
        var e = entries_1[_i];
        groups[e.group].push(e);
    }
    // Sort each group by count descending
    for (var _a = 0, _b = Object.values(groups); _a < _b.length; _a++) {
        var g = _b[_a];
        g.sort(function (a, b) { return b.count - a.count; });
    }
    var refined = [];
    // For each group, greedily pick representatives with distance threshold
    for (var _c = 0, _d = Object.entries(GROUP_BUDGET); _c < _d.length; _c++) {
        var _e = _d[_c], group = _e[0], budget = _e[1];
        var members = groups[group];
        if (!members.length)
            continue;
        // Aggressive merge distance for darks (near-black), gentler for others
        var distSq = group === "dark" ? 4000 : group === "light" ? 3000 : 2000;
        var accepted = [];
        for (var _f = 0, members_1 = members; _f < members_1.length; _f++) {
            var entry = members_1[_f];
            var merged = false;
            for (var _g = 0, accepted_2 = accepted; _g < accepted_2.length; _g++) {
                var rep = accepted_2[_g];
                var dr = entry.r - rep.r;
                var dg = entry.g - rep.g;
                var db = entry.b - rep.b;
                if (dr * dr + dg * dg + db * db < distSq) {
                    rep.count += entry.count;
                    merged = true;
                    break;
                }
            }
            if (!merged) {
                accepted.push(__assign({}, entry));
                if (accepted.length >= budget)
                    break;
            }
        }
        for (var _h = 0, accepted_3 = accepted; _h < accepted_3.length; _h++) {
            var _j = accepted_3[_h], r = _j.r, g = _j.g, b = _j.b, count = _j.count;
            refined.push({
                color: "#".concat(((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)),
                count: count,
            });
        }
    }
    // Sort final refined palette by count descending
    refined.sort(function (a, b) { return b.count - a.count; });
    // Ensure we're within budget
    if (refined.length > REFINED_MAX)
        return refined.slice(0, REFINED_MAX);
    return refined;
}
/**
 * Re-render the grid canvas, snapping each cell to its nearest refined
 * palette colour.  Produces cleaner, flatter visual blocks.
 */
function rerenderWithRefinedPalette(
// eslint-disable-next-line @typescript-eslint/no-explicit-any
ctx, pixels, canvasWidth, canvasHeight, cellPx, palette, lineWidth, lineColor) {
    var cols = Math.ceil(canvasWidth / cellPx);
    var rows = Math.ceil(canvasHeight / cellPx);
    var palRGB = palette.map(function (p) { return (0, utils_js_1.hexToRgb)(p.color); });
    // Re-fill each cell with its nearest refined palette colour
    for (var row = 0; row < rows; row++) {
        var cy = Math.min(row * cellPx + (cellPx >> 1), canvasHeight - 1);
        for (var col = 0; col < cols; col++) {
            var cx = Math.min(col * cellPx + (cellPx >> 1), canvasWidth - 1);
            var idx = (cy * canvasWidth + cx) * 4;
            var r = pixels[idx], g = pixels[idx + 1], b = pixels[idx + 2];
            var bestDist = Infinity, bestIdx = 0;
            for (var i = 0; i < palRGB.length; i++) {
                var _a = palRGB[i], pr = _a[0], pg = _a[1], pb = _a[2];
                var dr = r - pr, dg = g - pg, db = b - pb;
                var dist = dr * dr + dg * dg + db * db;
                if (dist < bestDist) {
                    bestDist = dist;
                    bestIdx = i;
                }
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
        var halfPx = lineWidth % 2 === 1 ? 0.5 : 0;
        for (var c = 0; c <= cols; c++) {
            var x = c * cellPx + halfPx;
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvasHeight);
        }
        for (var r = 0; r <= rows; r++) {
            var y = r * cellPx + halfPx;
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
function buildNumberMap(pixels, canvasWidth, canvasHeight, cellSize, palette) {
    var cols = Math.ceil(canvasWidth / cellSize);
    var rows = Math.ceil(canvasHeight / cellSize);
    var palRGB = palette.map(function (p) { return (0, utils_js_1.hexToRgb)(p.color); });
    var map = [];
    for (var row = 0; row < rows; row++) {
        var cy = Math.min(row * cellSize + (cellSize >> 1), canvasHeight - 1);
        var rowMap = [];
        for (var col = 0; col < cols; col++) {
            var cx = Math.min(col * cellSize + (cellSize >> 1), canvasWidth - 1);
            var idx = (cy * canvasWidth + cx) * 4;
            var r = pixels[idx], g = pixels[idx + 1], b = pixels[idx + 2];
            var bestDist = Infinity, bestIdx = 0;
            for (var i = 0; i < palRGB.length; i++) {
                var _a = palRGB[i], pr = _a[0], pg = _a[1], pb = _a[2];
                var dr = r - pr, dg = g - pg, db = b - pb;
                var dist = dr * dr + dg * dg + db * db;
                if (dist < bestDist) {
                    bestDist = dist;
                    bestIdx = i;
                }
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
function renderPaintByNumbers(coloredImageData, canvasWidth, canvasHeight, cellPx, palette, scaledLineWidth, lineColor, backgroundColor) {
    var cols = Math.ceil(canvasWidth / cellPx);
    var rows = Math.ceil(canvasHeight / cellPx);
    var numberMap = buildNumberMap(coloredImageData.data, canvasWidth, canvasHeight, cellPx, palette);
    var legendCols = Math.min(palette.length, LEGEND_COLS);
    var legendRows = Math.ceil(palette.length / LEGEND_COLS);
    var legendHeight = LEGEND_GAP + 24 + legendRows * LEGEND_ROW_HEIGHT + 16;
    var totalWidth = canvasWidth + PBN_GAP + canvasWidth;
    var totalHeight = canvasHeight + legendHeight;
    var pbnCanvas = (0, canvas_1.createCanvas)(totalWidth, totalHeight);
    var pbnCtx = pbnCanvas.getContext("2d");
    pbnCtx.imageSmoothingEnabled = false;
    pbnCtx.antialias = "none";
    // White background
    pbnCtx.fillStyle = "#ffffff";
    pbnCtx.fillRect(0, 0, totalWidth, totalHeight);
    // ── Left: colored grid (copy pixel data) ────────────────────────
    var srcImgData = pbnCtx.createImageData(canvasWidth, canvasHeight);
    srcImgData.data.set(coloredImageData.data);
    pbnCtx.putImageData(srcImgData, 0, 0);
    // ── Right: empty numbered grid ──────────────────────────────────
    var ox = canvasWidth + PBN_GAP; // offset-x for the number grid
    // Fill background for number grid
    pbnCtx.fillStyle = backgroundColor;
    pbnCtx.fillRect(ox, 0, canvasWidth, canvasHeight);
    // Grid lines
    if (scaledLineWidth > 0) {
        pbnCtx.strokeStyle = lineColor;
        pbnCtx.lineWidth = scaledLineWidth;
        pbnCtx.beginPath();
        var halfPx = scaledLineWidth % 2 === 1 ? 0.5 : 0;
        for (var c = 0; c <= cols; c++) {
            var x = ox + c * cellPx + halfPx;
            pbnCtx.moveTo(x, 0);
            pbnCtx.lineTo(x, canvasHeight);
        }
        for (var r = 0; r <= rows; r++) {
            var y = r * cellPx + halfPx;
            pbnCtx.moveTo(ox, y);
            pbnCtx.lineTo(ox + canvasWidth, y);
        }
        pbnCtx.stroke();
    }
    // Numbers in each cell
    var fontSize = Math.max(7, Math.min(cellPx * 0.5, 22));
    pbnCtx.fillStyle = "#444444";
    pbnCtx.font = "bold ".concat(fontSize, "px monospace");
    pbnCtx.textAlign = "center";
    pbnCtx.textBaseline = "middle";
    for (var row = 0; row < rows; row++) {
        for (var col = 0; col < cols; col++) {
            var num = numberMap[row][col];
            var cx = ox + col * cellPx + cellPx / 2;
            var cy = row * cellPx + cellPx / 2;
            pbnCtx.fillText(String(num), cx, cy);
        }
    }
    // ── Bottom: colour legend ───────────────────────────────────────
    var legendY = canvasHeight + LEGEND_GAP;
    // Title
    pbnCtx.fillStyle = "#111111";
    pbnCtx.font = "bold 18px sans-serif";
    pbnCtx.textAlign = "left";
    pbnCtx.textBaseline = "top";
    pbnCtx.fillText("Color Key", LEGEND_PAD_X, legendY);
    var itemStartY = legendY + 28;
    var itemWidth = Math.floor((totalWidth - LEGEND_PAD_X * 2) / legendCols);
    for (var i = 0; i < palette.length; i++) {
        var lCol = i % LEGEND_COLS;
        var lRow = Math.floor(i / LEGEND_COLS);
        var x = LEGEND_PAD_X + lCol * itemWidth;
        var y = itemStartY + lRow * LEGEND_ROW_HEIGHT;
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
        pbnCtx.fillText("".concat(i + 1, "  ").concat(palette[i].color), x + LEGEND_SWATCH + 8, y + 4 + LEGEND_SWATCH / 2);
    }
    return pbnCanvas.toBuffer("image/png");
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
function renderGrid(pixelData, width, height, options) {
    if (options === void 0) { options = {}; }
    var _a = options.gridSize, gridSize = _a === void 0 ? 10 : _a, _b = options.backgroundColor, backgroundColor = _b === void 0 ? "#ffffff" : _b, _c = options.fillColor, fillColor = _c === void 0 ? "#000000" : _c, _d = options.intensity, intensity = _d === void 0 ? 5 : _d, _e = options.colorMode, colorMode = _e === void 0 ? true : _e, rgbData = options.rgbData, _f = options.lineWidth, lineWidth = _f === void 0 ? 1 : _f, _g = options.lineColor, lineColor = _g === void 0 ? "#2a2a2a" : _g, _h = options.scale, scale = _h === void 0 ? 2 : _h, _j = options.refined, refined = _j === void 0 ? false : _j;
    var cols = Math.ceil(width / gridSize);
    var rows = Math.ceil(height / gridSize);
    // Scaled cell size — the canvas is rendered at `scale`× resolution
    // for a sharper final image while keeping the same grid structure.
    var cellPx = gridSize * scale;
    var canvasWidth = cols * cellPx;
    var canvasHeight = rows * cellPx;
    // Pre-compute integral images for O(1) per-cell lookups
    var sat = new utils_js_1.IntegralImage(pixelData, width, height);
    var satRGB = colorMode && rgbData
        ? new utils_js_1.IntegralImageRGB(rgbData, width, height)
        : null;
    var toneLUT = (0, utils_js_1.buildSigmoidLUT)(intensity);
    // Pre-parse fallback colours
    var _k = (0, utils_js_1.hexToRgb)(backgroundColor), bgR = _k[0], bgG = _k[1], bgB = _k[2];
    var _l = (0, utils_js_1.hexToRgb)(fillColor), fR = _l[0], fG = _l[1], fB = _l[2];
    var canvas = (0, canvas_1.createCanvas)(canvasWidth, canvasHeight);
    var ctx = canvas.getContext("2d");
    // Disable anti-aliasing — ensures small cells render as sharp squares,
    // not blurred dots.  Also prevents sub-pixel bleed on grid lines.
    ctx.imageSmoothingEnabled = false;
    ctx.antialias = "none"; // @napi-rs/canvas specific
    // Fill background
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    // Grab depth-LUT references for the hot loop
    var lightScale = DEPTH_LUT.lightScale, satScale = DEPTH_LUT.satScale, coolR = DEPTH_LUT.coolR, coolG = DEPTH_LUT.coolG, coolB = DEPTH_LUT.coolB;
    // ── Step 1: Fill each cell ──────────────────────────────────────
    for (var row = 0; row < rows; row++) {
        var srcY = row * gridSize;
        var cellH = Math.min(gridSize, height - srcY);
        for (var col = 0; col < cols; col++) {
            var srcX = col * gridSize;
            var cellW = Math.min(gridSize, width - srcX);
            var brightness = sat.average(srcX, srcY, cellW, cellH);
            // darkness: 0-255 quantised index into tone & depth LUTs
            var darkF = toneLUT[(brightness + 0.5) | 0]; // fast round
            var darkIdx = (darkF * 255 + 0.5) | 0; // quantise to 0-255
            var r = void 0, g = void 0, b = void 0;
            if (satRGB) {
                // ── Colour-theory shading (HSL-based, LUT-accelerated) ──
                var _m = satRGB.average(srcX, srcY, cellW, cellH), cr = _m[0], cg = _m[1], cb = _m[2];
                var _o = (0, utils_js_1.rgbToHsl)(cr, cg, cb), h = _o[0], s = _o[1], l = _o[2];
                l *= lightScale[darkIdx];
                s = Math.min(1, s * satScale[darkIdx]);
                var _p = (0, utils_js_1.hslToRgb)(h, s, l), outR = _p[0], outG = _p[1], outB = _p[2];
                // Apply cool-shadow tint
                r = outR * coolR[darkIdx];
                g = outG * coolG[darkIdx];
                b = Math.min(255, outB + coolB[darkIdx]);
            }
            else {
                // ── Single-colour lerp (bg → fill) ──
                r = bgR + (fR - bgR) * darkF;
                g = bgG + (fG - bgG) * darkF;
                b = bgB + (fB - bgB) * darkF;
            }
            var rr = (r + 0.5) | 0, gg = (g + 0.5) | 0, bb = (b + 0.5) | 0;
            ctx.fillStyle = "rgb(".concat(rr, ",").concat(gg, ",").concat(bb, ")");
            ctx.fillRect(col * cellPx, row * cellPx, cellPx, cellPx);
        }
    }
    // ── Step 2: Draw grid lines (single batched path) ───────────────
    var scaledLineWidth = lineWidth * scale;
    if (scaledLineWidth > 0) {
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = scaledLineWidth;
        ctx.beginPath();
        // Offset by 0.5 for odd lineWidths to snap to pixel grid and
        // avoid sub-pixel anti-aliasing blur that makes lines look soft/round.
        var halfPx = scaledLineWidth % 2 === 1 ? 0.5 : 0;
        // Vertical lines
        for (var c = 0; c <= cols; c++) {
            var x = c * cellPx + halfPx;
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvasHeight);
        }
        // Horizontal lines
        for (var r = 0; r <= rows; r++) {
            var y = r * cellPx + halfPx;
            ctx.moveTo(0, y);
            ctx.lineTo(canvasWidth, y);
        }
        ctx.stroke(); // single draw call for entire grid
    }
    // ── Build palette from final rendered image ─────────────────────
    // Sample the centre pixel of every cell, collect exact hex values,
    // then cluster-merge near-identical colours.
    var imageData = ctx.getImageData(0, 0, canvasWidth, canvasHeight);
    var palette = extractPalette(imageData.data, canvasWidth, canvasHeight, cellPx, MAX_PALETTE);
    // ── Optional: Refine palette (8–12 perceptual colors) ───────────
    if (refined) {
        palette = refinePalette(palette);
        // Re-render every cell snapped to the refined palette
        rerenderWithRefinedPalette(ctx, imageData.data, canvasWidth, canvasHeight, cellPx, palette, scaledLineWidth, lineColor);
        // Re-read the canvas after re-render
        imageData = ctx.getImageData(0, 0, canvasWidth, canvasHeight);
        // Recount with the refined palette (counts update to match re-rendered cells)
        palette = extractPalette(imageData.data, canvasWidth, canvasHeight, cellPx, REFINED_MAX);
        console.log("   \uD83C\uDFAF Refined palette: ".concat(palette.length, " colours"));
    }
    // ── Render paint-by-numbers companion ───────────────────────────
    var coloredBuffer = canvas.toBuffer("image/png");
    var paintByNumbersBuffer = renderPaintByNumbers(imageData, canvasWidth, canvasHeight, cellPx, palette, scaledLineWidth, lineColor, backgroundColor);
    return { buffer: coloredBuffer, paintByNumbersBuffer: paintByNumbersBuffer, palette: palette };
}
/**
 * Renders the same grid as an SVG string (scalable, no raster).
 */
function renderGridSVG(pixelData, width, height, options) {
    if (options === void 0) { options = {}; }
    var _a = options.gridSize, gridSize = _a === void 0 ? 10 : _a, _b = options.backgroundColor, backgroundColor = _b === void 0 ? "#ffffff" : _b, _c = options.fillColor, fillColor = _c === void 0 ? "#000000" : _c, _d = options.intensity, intensity = _d === void 0 ? 5 : _d, _e = options.colorMode, colorMode = _e === void 0 ? true : _e, rgbData = options.rgbData, _f = options.lineWidth, lineWidth = _f === void 0 ? 1 : _f, _g = options.lineColor, lineColor = _g === void 0 ? "#2a2a2a" : _g;
    var cols = Math.ceil(width / gridSize);
    var rows = Math.ceil(height / gridSize);
    var svgWidth = cols * gridSize;
    var svgHeight = rows * gridSize;
    var sat = new utils_js_1.IntegralImage(pixelData, width, height);
    var satRGB = colorMode && rgbData
        ? new utils_js_1.IntegralImageRGB(rgbData, width, height)
        : null;
    var toneLUT = (0, utils_js_1.buildSigmoidLUT)(intensity);
    var _h = (0, utils_js_1.hexToRgb)(backgroundColor), bgR = _h[0], bgG = _h[1], bgB = _h[2];
    var _j = (0, utils_js_1.hexToRgb)(fillColor), fR = _j[0], fG = _j[1], fB = _j[2];
    var lightScale = DEPTH_LUT.lightScale, satScale = DEPTH_LUT.satScale, coolR = DEPTH_LUT.coolR, coolG = DEPTH_LUT.coolG, coolB = DEPTH_LUT.coolB;
    var elements = [];
    // ── Cell fills ────────────────────────────────────────────────
    for (var row = 0; row < rows; row++) {
        var srcY = row * gridSize;
        var cellH = Math.min(gridSize, height - srcY);
        for (var col = 0; col < cols; col++) {
            var srcX = col * gridSize;
            var cellW = Math.min(gridSize, width - srcX);
            var brightness = sat.average(srcX, srcY, cellW, cellH);
            var darkF = toneLUT[(brightness + 0.5) | 0];
            var darkIdx = (darkF * 255 + 0.5) | 0;
            var r = void 0, g = void 0, b = void 0;
            if (satRGB) {
                var _k = satRGB.average(srcX, srcY, cellW, cellH), cr = _k[0], cg = _k[1], cb = _k[2];
                var _l = (0, utils_js_1.rgbToHsl)(cr, cg, cb), h = _l[0], s = _l[1], l = _l[2];
                l *= lightScale[darkIdx];
                s = Math.min(1, s * satScale[darkIdx]);
                var _m = (0, utils_js_1.hslToRgb)(h, s, l), outR = _m[0], outG = _m[1], outB = _m[2];
                r = outR * coolR[darkIdx];
                g = outG * coolG[darkIdx];
                b = Math.min(255, outB + coolB[darkIdx]);
            }
            else {
                r = bgR + (fR - bgR) * darkF;
                g = bgG + (fG - bgG) * darkF;
                b = bgB + (fB - bgB) * darkF;
            }
            var color = "rgb(".concat((r + 0.5) | 0, ",").concat((g + 0.5) | 0, ",").concat((b + 0.5) | 0, ")");
            elements.push("  <rect x=\"".concat(srcX, "\" y=\"").concat(srcY, "\" width=\"").concat(gridSize, "\" height=\"").concat(gridSize, "\" fill=\"").concat(color, "\" />"));
        }
    }
    // ── Grid lines ────────────────────────────────────────────────
    if (lineWidth > 0) {
        for (var c = 0; c <= cols; c++) {
            var x = c * gridSize;
            elements.push("  <line x1=\"".concat(x, "\" y1=\"0\" x2=\"").concat(x, "\" y2=\"").concat(svgHeight, "\" stroke=\"").concat(lineColor, "\" stroke-width=\"").concat(lineWidth, "\" />"));
        }
        for (var rr = 0; rr <= rows; rr++) {
            var y = rr * gridSize;
            elements.push("  <line x1=\"0\" y1=\"".concat(y, "\" x2=\"").concat(svgWidth, "\" y2=\"").concat(y, "\" stroke=\"").concat(lineColor, "\" stroke-width=\"").concat(lineWidth, "\" />"));
        }
    }
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"".concat(svgWidth, "\" height=\"").concat(svgHeight, "\" viewBox=\"0 0 ").concat(svgWidth, " ").concat(svgHeight, "\">\n  <rect width=\"100%\" height=\"100%\" fill=\"").concat(backgroundColor, "\" />\n  <g>\n").concat(elements.join("\n"), "\n  </g>\n</svg>");
}
