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
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
Object.defineProperty(exports, "__esModule", { value: true });
var dotenv_1 = require("dotenv");
var node_path_1 = require("node:path");
(0, dotenv_1.config)({ path: node_path_1.default.resolve(__dirname, "../../../.env") });
var bullmq_1 = require("bullmq");
var shared_1 = require("@repo/shared");
var processImage_js_1 = require("./processors/processImage.js");
// ── Drain stale jobs on startup ────────────────────────────────────
// Old-format jobs (pre-grid-rewrite) may produce unexpected output.
// Remove any WAITING or DELAYED jobs so only fresh submissions run.
function drainStaleJobs() {
    return __awaiter(this, void 0, void 0, function () {
        var queue, waiting, delayed, staleCount, _i, _a, job;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    queue = new bullmq_1.Queue(shared_1.QUEUE_NAME, { connection: (0, shared_1.getRedisConnection)() });
                    _b.label = 1;
                case 1:
                    _b.trys.push([1, , 10, 12]);
                    return [4 /*yield*/, queue.getWaiting()];
                case 2:
                    waiting = _b.sent();
                    return [4 /*yield*/, queue.getDelayed()];
                case 3:
                    delayed = _b.sent();
                    staleCount = waiting.length + delayed.length;
                    if (!(staleCount > 0)) return [3 /*break*/, 8];
                    console.log("\uD83E\uDDF9 Draining ".concat(staleCount, " stale jobs (").concat(waiting.length, " waiting, ").concat(delayed.length, " delayed)\u2026"));
                    _i = 0, _a = __spreadArray(__spreadArray([], waiting, true), delayed, true);
                    _b.label = 4;
                case 4:
                    if (!(_i < _a.length)) return [3 /*break*/, 7];
                    job = _a[_i];
                    return [4 /*yield*/, job.remove()];
                case 5:
                    _b.sent();
                    _b.label = 6;
                case 6:
                    _i++;
                    return [3 /*break*/, 4];
                case 7:
                    console.log("\uD83E\uDDF9 Drained ".concat(staleCount, " stale jobs"));
                    return [3 /*break*/, 9];
                case 8:
                    console.log("🧹 No stale jobs in queue");
                    _b.label = 9;
                case 9: return [3 /*break*/, 12];
                case 10: return [4 /*yield*/, queue.close()];
                case 11:
                    _b.sent();
                    return [7 /*endfinally*/];
                case 12: return [2 /*return*/];
            }
        });
    });
}
drainStaleJobs().catch(function (err) {
    console.warn("⚠️  Failed to drain stale jobs:", err.message);
});
var worker = new bullmq_1.Worker(shared_1.QUEUE_NAME, function (job) { return __awaiter(void 0, void 0, void 0, function () {
    var _a;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0:
                console.log("\uD83D\uDCE5 Job ".concat(job.id, " received: ").concat(job.name));
                _a = job.name;
                switch (_a) {
                    case "process-image": return [3 /*break*/, 1];
                }
                return [3 /*break*/, 3];
            case 1: return [4 /*yield*/, (0, processImage_js_1.processImage)(job)];
            case 2: return [2 /*return*/, _b.sent()];
            case 3: throw new Error("Unknown job type: ".concat(job.name));
        }
    });
}); }, {
    connection: (0, shared_1.getRedisConnection)(),
    concurrency: 5,
});
worker.on("completed", function (job) {
    console.log("\u2705 Job ".concat(job.id, " completed"));
});
worker.on("failed", function (job, err) {
    console.error("\u274C Job ".concat(job === null || job === void 0 ? void 0 : job.id, " failed:"), err.message);
});
worker.on("ready", function () {
    console.log("🏭 Worker ready and listening for jobs…");
});
// Graceful shutdown
var shutdown = function () { return __awaiter(void 0, void 0, void 0, function () {
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                console.log("\n🛑 Shutting down worker…");
                return [4 /*yield*/, worker.close()];
            case 1:
                _a.sent();
                process.exit(0);
                return [2 /*return*/];
        }
    });
}); };
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
console.log("🏭 Image processing worker started");
