import { config } from "dotenv";
import path from "node:path";

// Load .env from monorepo root
config({ path: path.resolve(__dirname, "../../../.env") });

import express from "express";
import cors from "cors";
import { jobRoutes } from "./routes/jobs.js";
import { styleRoutes } from "./routes/styles.js";
import { errorHandler } from "./middleware/error.js";
import { LocalStorage } from "@repo/storage";

const app = express();
const PORT = parseInt(process.env.API_PORT || "4000", 10);

// Middleware
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3002",
    credentials: true,
  }),
);
app.use(express.json());

// Serve uploaded files in development
if (process.env.STORAGE_PROVIDER !== "s3") {
  const localStorage = new LocalStorage(
    process.env.UPLOAD_DIR || "./uploads",
  );
  app.use("/uploads", express.static(localStorage.getBasePath()));
}

// Routes
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use("/api/jobs", jobRoutes);
app.use("/api/styles", styleRoutes);

// Error handler
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`🚀 API server running on http://localhost:${PORT}`);
});
