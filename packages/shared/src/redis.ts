import type { ConnectionOptions } from "bullmq";

export function getRedisConnection(): ConnectionOptions {
  return {
    host: process.env.REDIS_HOST || "localhost",
    port: parseInt(process.env.REDIS_PORT || "6379", 10),
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: null, // Required for BullMQ workers
  };
}
