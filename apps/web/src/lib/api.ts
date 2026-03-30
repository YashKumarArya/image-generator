const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export interface CreateJobResponse {
  jobId: string;
  bullmqJobId: string;
  status: string;
}

export interface PaletteEntry {
  color: string;
  count: number;
}

export interface JobStatusResponse {
  jobId: string;
  state: string;
  progress: number;
  resultUrl: string | null;
  errorMessage: string | null;
  palette: PaletteEntry[] | null;
  paintByNumbersUrl: string | null;
  style?: string | null;
  sourceAssetId?: string | null;
  params?: Record<string, unknown> | null;
}

export interface StylePreset {
  id: string;
  name: string;
  description: string | null;
  style: "GRID" | "HALFTONE";
  params: Record<string, unknown>;
  thumbnailUrl: string | null;
}

export async function createJob(
  file: File,
  style: string,
  params: Record<string, unknown>
): Promise<CreateJobResponse> {
  const form = new FormData();
  form.append("image", file);
  form.append("style", style);
  form.append("params", JSON.stringify(params));

  const res = await fetch(`${API_BASE}/api/jobs`, {
    method: "POST",
    body: form,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Upload failed (${res.status})`);
  }

  return res.json();
}

export async function getJobStatus(jobId: string): Promise<JobStatusResponse> {
  const res = await fetch(`${API_BASE}/api/jobs/${jobId}/status`);
  if (!res.ok) throw new Error("Failed to fetch job status");
  return res.json();
}

export async function getStyles(): Promise<StylePreset[]> {
  const res = await fetch(`${API_BASE}/api/styles`);
  if (!res.ok) throw new Error("Failed to fetch styles");
  return res.json();
}

export async function refineJob(jobId: string): Promise<CreateJobResponse> {
  const res = await fetch(`${API_BASE}/api/jobs/${jobId}/refine`, {
    method: "POST",
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Refine failed (${res.status})`);
  }
  return res.json();
}

/** Resolve a potentially relative result URL to an absolute one */
export function resolveResultUrl(url: string): string {
  if (url.startsWith("http")) return url;
  return `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}`;
}
