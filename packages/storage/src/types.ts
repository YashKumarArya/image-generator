export interface StorageProvider {
  /** Upload a file. Returns the storage key. */
  upload(key: string, body: Buffer, contentType: string): Promise<string>;
  /** Download a file by key. */
  download(key: string): Promise<Buffer>;
  /** Get a URL for the file (local path or presigned URL). */
  getUrl(key: string, expiresIn?: number): Promise<string>;
  /** Delete a file by key. */
  delete(key: string): Promise<void>;
  /** Check if a file exists. */
  exists(key: string): Promise<boolean>;
}
