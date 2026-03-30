import type { StorageProvider } from "./types.js";
import { LocalStorage } from "./local.js";
import { S3Storage } from "./s3.js";

export function createStorage(): StorageProvider {
  if (process.env.STORAGE_PROVIDER === "s3") {
    return new S3Storage({
      region: process.env.AWS_REGION!,
      bucket: process.env.S3_BUCKET!,
      accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
      endpoint: process.env.S3_ENDPOINT,
    });
  }
  return new LocalStorage(process.env.UPLOAD_DIR || "./uploads");
}

export { LocalStorage } from "./local.js";
export { S3Storage, type S3Config } from "./s3.js";
export type { StorageProvider } from "./types.js";
