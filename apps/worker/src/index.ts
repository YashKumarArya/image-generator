import { config } from "dotenv";
import path from "node:path";

config({ path: path.resolve(__dirname, "../../../.env") });

import { Worker, Job, Queue } from "bullmq";
import { QUEUE_NAME, getRedisConnection } from "@repo/shared";
import { processImage } from "./processors/processImage.js";

// ── Drain stale jobs on startup ────────────────────────────────────
// Old-format jobs (pre-grid-rewrite) may produce unexpected output.
// Remove any WAITING or DELAYED jobs so only fresh submissions run.
async function drainStaleJobs() {
  const queue = new Queue(QUEUE_NAME, { connection: getRedisConnection() });
  try {
    const waiting = await queue.getWaiting();
    const delayed = await queue.getDelayed();
    const staleCount = waiting.length + delayed.length;
    if (staleCount > 0) {
      console.log(`🧹 Draining ${staleCount} stale jobs (${waiting.length} waiting, ${delayed.length} delayed)…`);
      for (const job of [...waiting, ...delayed]) {
        await job.remove();
      }
      console.log(`🧹 Drained ${staleCount} stale jobs`);
    } else {
      console.log("🧹 No stale jobs in queue");
    }
  } finally {
    await queue.close();
  }
}

drainStaleJobs().catch((err) => {
  console.warn("⚠️  Failed to drain stale jobs:", err.message);
});

const worker = new Worker(
  QUEUE_NAME,
  async (job: Job) => {
    console.log(`📥 Job ${job.id} received: ${job.name}`);

    switch (job.name) {
      case "process-image":
        return await processImage(job);
      default:
        throw new Error(`Unknown job type: ${job.name}`);
    }
  },
  {
    connection: getRedisConnection(),
    concurrency: 5,
  },
);

worker.on("completed", (job) => {
  console.log(`✅ Job ${job.id} completed`);
});

worker.on("failed", (job, err) => {
  console.error(`❌ Job ${job?.id} failed:`, err.message);
});

worker.on("ready", () => {
  console.log("🏭 Worker ready and listening for jobs…");
});

// Graceful shutdown
const shutdown = async () => {
  console.log("\n🛑 Shutting down worker…");
  await worker.close();
  process.exit(0);
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

console.log("🏭 Image processing worker started");
