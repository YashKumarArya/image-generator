"use strict";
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
exports.preprocessImage = preprocessImage;
var sharp_1 = require("sharp");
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
function preprocessImage(input_1) {
    return __awaiter(this, arguments, void 0, function (input, options) {
        var _a, maxDimension, _b, contrast, _c, brightness, _d, normalise, _e, sharpenSigma, _f, extractColor, resized, rgbData, colorPipeline, a, b, colorResult, pipeline, a, b, _g, data, info;
        if (options === void 0) { options = {}; }
        return __generator(this, function (_h) {
            switch (_h.label) {
                case 0:
                    _a = options.maxDimension, maxDimension = _a === void 0 ? 2000 : _a, _b = options.contrast, contrast = _b === void 0 ? 1.2 : _b, _c = options.brightness, brightness = _c === void 0 ? 1.0 : _c, _d = options.normalise, normalise = _d === void 0 ? true : _d, _e = options.sharpenSigma, sharpenSigma = _e === void 0 ? 1.0 : _e, _f = options.extractColor, extractColor = _f === void 0 ? false : _f;
                    resized = (0, sharp_1.default)(input).resize(maxDimension, maxDimension, {
                        fit: "inside",
                        withoutEnlargement: true,
                    });
                    if (!extractColor) return [3 /*break*/, 2];
                    colorPipeline = resized.clone()
                        .modulate({ saturation: 1.15 }) // Slightly boost saturation for richer colours
                        .removeAlpha();
                    // Match the same brightness/contrast applied to the greyscale path
                    if (contrast !== 1.0) {
                        a = contrast;
                        b = -(128 * a - 128);
                        colorPipeline = colorPipeline.linear(a, b);
                    }
                    if (brightness !== 1.0) {
                        colorPipeline = colorPipeline.modulate({ brightness: brightness });
                    }
                    return [4 /*yield*/, colorPipeline.raw().toBuffer({ resolveWithObject: true })];
                case 1:
                    colorResult = _h.sent();
                    rgbData = colorResult.data;
                    _h.label = 2;
                case 2:
                    pipeline = resized.clone().grayscale();
                    // Auto-normalise — stretches luminance to full 0–255 range
                    if (normalise) {
                        pipeline = pipeline.normalise();
                    }
                    // Contrast: output = a * input + b  where a = contrast, b = -(128*a - 128)
                    if (contrast !== 1.0) {
                        a = contrast;
                        b = -(128 * a - 128);
                        pipeline = pipeline.linear(a, b);
                    }
                    // Brightness
                    if (brightness !== 1.0) {
                        pipeline = pipeline.modulate({ brightness: brightness });
                    }
                    // Sharpen
                    if (sharpenSigma > 0) {
                        pipeline = pipeline.sharpen({ sigma: sharpenSigma });
                    }
                    return [4 /*yield*/, pipeline
                            .raw()
                            .toBuffer({ resolveWithObject: true })];
                case 3:
                    _g = _h.sent(), data = _g.data, info = _g.info;
                    return [2 /*return*/, {
                            pixelData: data,
                            rgbData: rgbData,
                            width: info.width,
                            height: info.height,
                        }];
            }
        });
    });
}
