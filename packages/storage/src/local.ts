import fs from "node:fs/promises";
import path from "node:path";
import type { StorageProvider } from "./types.js";

export class LocalStorage implements StorageProvider {
  private basePath: string;

  constructor(basePath: string = "./uploads") {
    this.basePath = path.resolve(basePath);
  }

  async upload(key: string, body: Buffer, _contentType: string): Promise<string> {
    const filePath = path.join(this.basePath, key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, body);
    return key;
  }

  async download(key: string): Promise<Buffer> {
    return fs.readFile(path.join(this.basePath, key));
  }

  async getUrl(key: string): Promise<string> {
    return `/uploads/${key}`;
  }

  async delete(key: string): Promise<void> {
    await fs.unlink(path.join(this.basePath, key)).catch(() => {});
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fs.access(path.join(this.basePath, key));
      return true;
    } catch {
      return false;
    }
  }

  /** Get the absolute filesystem path (used by Express static serving) */
  getBasePath(): string {
    return this.basePath;
  }
}
