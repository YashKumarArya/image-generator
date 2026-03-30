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
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.processImage = processImage;
var db_1 = require("@repo/db");
var storage_1 = require("@repo/storage");
var preprocessing_js_1 = require("../preprocessing.js");
var grid_js_1 = require("../renderers/grid.js");
var halftone_js_1 = require("../renderers/halftone.js");
var sharp_1 = require("sharp");
/** Bump this whenever the rendering pipeline changes.
 *  Logged on every job so stale-worker issues are immediately obvious. */
var RENDERER_VERSION = "2.1.0-grid-lines";
var _storage = null;
function getStorage() {
    if (!_storage)
        _storage = (0, storage_1.createStorage)();
    return _storage;
}
function processImage(job) {
    return __awaiter(this, void 0, void 0, function () {
        var _a, imageJobId, sourceAssetId, style, params, sourceAsset, storage, sourceBuffer, contrast, brightness, _b, pixelData, rgbData, width, height, outputBuffer, palette, paintByNumbersBuffer, gridParams, useColor, gridResult, halftoneParams, optimised, pbnUrl, pbnOptimised, pbnKey, resultKey, outputMeta, outWidth, outHeight, resultAsset, _c, _d, error_1, message;
        var _e, _f;
        var _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u;
        return __generator(this, function (_v) {
            switch (_v.label) {
                case 0:
                    _a = job.data, imageJobId = _a.imageJobId, sourceAssetId = _a.sourceAssetId, style = _a.style, params = _a.params;
                    _v.label = 1;
                case 1:
                    _v.trys.push([1, 23, , 25]);
                    // Mark job as processing
                    return [4 /*yield*/, db_1.prisma.imageJob.update({
                            where: { id: imageJobId },
                            data: { status: "PROCESSING", startedAt: new Date() },
                        })];
                case 2:
                    // Mark job as processing
                    _v.sent();
                    // ── Step 1: Download source image ──────────────────────────────
                    return [4 /*yield*/, job.updateProgress(10)];
                case 3:
                    // ── Step 1: Download source image ──────────────────────────────
                    _v.sent();
                    return [4 /*yield*/, db_1.prisma.imageAsset.findUniqueOrThrow({
                            where: { id: sourceAssetId },
                        })];
                case 4:
                    sourceAsset = _v.sent();
                    storage = getStorage();
                    return [4 /*yield*/, storage.download(sourceAsset.storagePath)];
                case 5:
                    sourceBuffer = _v.sent();
                    console.log("   \uD83D\uDCF7 Source: ".concat(sourceAsset.filename, " (").concat(sourceBuffer.length, " bytes)"));
                    // ── Step 2: Preprocess ─────────────────────────────────────────
                    return [4 /*yield*/, job.updateProgress(30)];
                case 6:
                    // ── Step 2: Preprocess ─────────────────────────────────────────
                    _v.sent();
                    contrast = "contrast" in params ? params.contrast : 1.2;
                    brightness = "brightness" in params ? params.brightness : 1.0;
                    return [4 /*yield*/, (0, preprocessing_js_1.preprocessImage)(sourceBuffer, {
                            maxDimension: 2000,
                            contrast: contrast,
                            brightness: brightness,
                            sharpenSigma: 1.0,
                            extractColor: true,
                        })];
                case 7:
                    _b = _v.sent(), pixelData = _b.pixelData, rgbData = _b.rgbData, width = _b.width, height = _b.height;
                    console.log("   \u2699\uFE0F  Preprocessed: ".concat(width, "\u00D7").concat(height, " (+ RGB)"));
                    // ── Step 3: Render ─────────────────────────────────────────────
                    return [4 /*yield*/, job.updateProgress(50)];
                case 8:
                    // ── Step 3: Render ─────────────────────────────────────────────
                    _v.sent();
                    outputBuffer = void 0;
                    console.log("   \uD83C\uDFAF Renderer v".concat(RENDERER_VERSION, " | style=").concat(style, " | params=").concat(JSON.stringify(params)));
                    palette = null;
                    paintByNumbersBuffer = null;
                    if (style === "GRID") {
                        gridParams = params;
                        // Sanity check: reject halftone-specific keys that would indicate wrong params
                        if ('dotSpacing' in gridParams || 'gamma' in gridParams || 'shape' in gridParams) {
                            console.warn("   \u26A0\uFE0F  Grid job received halftone params \u2014 possible style/param mismatch!");
                        }
                        useColor = gridParams.colorMode !== false || !('lineWidth' in gridParams);
                        gridResult = (0, grid_js_1.renderGrid)(pixelData, width, height, {
                            gridSize: (_g = gridParams.gridSize) !== null && _g !== void 0 ? _g : 10,
                            backgroundColor: (_h = gridParams.backgroundColor) !== null && _h !== void 0 ? _h : "#ffffff",
                            fillColor: (_j = gridParams.fillColor) !== null && _j !== void 0 ? _j : "#000000",
                            intensity: (_k = gridParams.intensity) !== null && _k !== void 0 ? _k : 5,
                            colorMode: useColor,
                            lineWidth: (_l = gridParams.lineWidth) !== null && _l !== void 0 ? _l : 1,
                            lineColor: (_m = gridParams.lineColor) !== null && _m !== void 0 ? _m : "#2a2a2a",
                            rgbData: rgbData,
                            refined: (_o = gridParams.refined) !== null && _o !== void 0 ? _o : false,
                        });
                        outputBuffer = gridResult.buffer;
                        palette = gridResult.palette;
                        paintByNumbersBuffer = gridResult.paintByNumbersBuffer;
                        console.log("   \uD83D\uDD32 Grid rendered (".concat(outputBuffer.length, " bytes, ").concat(palette.length, " palette colours, PBN ").concat(paintByNumbersBuffer.length, " bytes)"));
                    }
                    else if (style === "HALFTONE") {
                        halftoneParams = params;
                        outputBuffer = (0, halftone_js_1.renderHalftone)(pixelData, width, height, {
                            dotSpacing: halftoneParams.dotSpacing,
                            maxRadius: halftoneParams.maxRadius,
                            backgroundColor: halftoneParams.backgroundColor,
                            dotColor: halftoneParams.dotColor,
                            gamma: (_p = halftoneParams.gamma) !== null && _p !== void 0 ? _p : 1.8,
                            angle: (_q = halftoneParams.angle) !== null && _q !== void 0 ? _q : 0,
                            shape: (_r = halftoneParams.shape) !== null && _r !== void 0 ? _r : "circle",
                            colorMode: (_s = halftoneParams.colorMode) !== null && _s !== void 0 ? _s : false,
                            rgbData: rgbData,
                        });
                        console.log("   \u26AB Halftone rendered (".concat(outputBuffer.length, " bytes)"));
                    }
                    else {
                        throw new Error("Unknown style: ".concat(style));
                    }
                    // ── Step 3b: Optimise PNG output with Sharp ────────────────────
                    return [4 /*yield*/, job.updateProgress(75)];
                case 9:
                    // ── Step 3b: Optimise PNG output with Sharp ────────────────────
                    _v.sent();
                    return [4 /*yield*/, (0, sharp_1.default)(outputBuffer)
                            .png({ compressionLevel: 9, effort: 7, palette: false })
                            .toBuffer()];
                case 10:
                    optimised = _v.sent();
                    console.log("   \uD83D\uDCE6 Optimised PNG: ".concat(outputBuffer.length, " \u2192 ").concat(optimised.length, " bytes (").concat(Math.round((1 - optimised.length / outputBuffer.length) * 100), "% smaller)"));
                    pbnUrl = null;
                    if (!paintByNumbersBuffer) return [3 /*break*/, 14];
                    return [4 /*yield*/, (0, sharp_1.default)(paintByNumbersBuffer)
                            .png({ compressionLevel: 9, effort: 7, palette: false })
                            .toBuffer()];
                case 11:
                    pbnOptimised = _v.sent();
                    pbnKey = "results/pbn-".concat(Date.now(), "-").concat(imageJobId, ".png");
                    return [4 /*yield*/, storage.upload(pbnKey, pbnOptimised, "image/png")];
                case 12:
                    _v.sent();
                    return [4 /*yield*/, storage.getUrl(pbnKey)];
                case 13:
                    pbnUrl = _v.sent();
                    console.log("   \uD83C\uDFA8 PBN: ".concat(paintByNumbersBuffer.length, " \u2192 ").concat(pbnOptimised.length, " bytes, uploaded"));
                    _v.label = 14;
                case 14: 
                // ── Step 4: Upload result ──────────────────────────────────────
                return [4 /*yield*/, job.updateProgress(85)];
                case 15:
                    // ── Step 4: Upload result ──────────────────────────────────────
                    _v.sent();
                    resultKey = "results/".concat(Date.now(), "-").concat(imageJobId, ".png");
                    return [4 /*yield*/, storage.upload(resultKey, optimised, "image/png")];
                case 16:
                    _v.sent();
                    // ── Step 5: Create result asset & update job ───────────────────
                    return [4 /*yield*/, job.updateProgress(95)];
                case 17:
                    // ── Step 5: Create result asset & update job ───────────────────
                    _v.sent();
                    return [4 /*yield*/, (0, sharp_1.default)(optimised).metadata()];
                case 18:
                    outputMeta = _v.sent();
                    outWidth = (_t = outputMeta.width) !== null && _t !== void 0 ? _t : width;
                    outHeight = (_u = outputMeta.height) !== null && _u !== void 0 ? _u : height;
                    _d = (_c = db_1.prisma.imageAsset).create;
                    _e = {};
                    _f = {
                        filename: "".concat(style.toLowerCase(), "-").concat(imageJobId, ".png"),
                        mimeType: "image/png",
                        size: optimised.length,
                        width: outWidth,
                        height: outHeight,
                        storageProvider: process.env.STORAGE_PROVIDER === "s3" ? "S3" : "LOCAL",
                        storagePath: resultKey
                    };
                    return [4 /*yield*/, storage.getUrl(resultKey)];
                case 19: return [4 /*yield*/, _d.apply(_c, [(_e.data = (_f.publicUrl = _v.sent(),
                            _f.userId = sourceAsset.userId,
                            _f),
                            _e)])];
                case 20:
                    resultAsset = _v.sent();
                    return [4 /*yield*/, db_1.prisma.imageJob.update({
                            where: { id: imageJobId },
                            data: __assign({ status: "COMPLETED", progress: 100, resultAssetId: resultAsset.id, completedAt: new Date() }, (palette
                                ? { metadata: __assign({ palette: palette }, (pbnUrl ? { paintByNumbersUrl: pbnUrl } : {})) }
                                : {})),
                        })];
                case 21:
                    _v.sent();
                    return [4 /*yield*/, job.updateProgress(100)];
                case 22:
                    _v.sent();
                    console.log("   \u2705 Job ".concat(imageJobId, " completed"));
                    return [2 /*return*/, { resultAssetId: resultAsset.id, outputPath: resultKey }];
                case 23:
                    error_1 = _v.sent();
                    message = error_1 instanceof Error ? error_1.message : "Unknown error";
                    return [4 /*yield*/, db_1.prisma.imageJob.update({
                            where: { id: imageJobId },
                            data: {
                                status: "FAILED",
                                errorMessage: message,
                            },
                        })];
                case 24:
                    _v.sent();
                    throw error_1;
                case 25: return [2 /*return*/];
            }
        });
    });
}
