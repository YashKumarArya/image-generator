"use client";

import { useState, useMemo, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import type { GridParams, HalftoneParams } from "@repo/shared";
import { DEFAULT_PARAMS } from "@repo/shared";
import { createJob, getJobStatus, refineJob } from "@/lib/api";
import { ImageDropzone } from "@/components/ImageDropzone";
import { StyleSelector } from "@/components/StyleSelector";
import { ParamSliders } from "@/components/ParamSliders";
import { ProgressBar } from "@/components/ProgressBar";
import { ResultView } from "@/components/ResultView";
import { Sparkles, RotateCcw } from "lucide-react";

type Style = "GRID" | "HALFTONE";

export default function Home() {
  // ── Form state ──────────────────────────────────────────────────
  const [file, setFile] = useState<File | null>(null);
  const [style, setStyle] = useState<Style>("GRID");
  const [gridParams, setGridParams] = useState<GridParams>({
    ...DEFAULT_PARAMS.GRID,
  });
  const [halftoneParams, setHalftoneParams] = useState<HalftoneParams>({
    ...DEFAULT_PARAMS.HALFTONE,
  });

  const previewUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file]
  );

  // ── Job state ───────────────────────────────────────────────────
  const [jobId, setJobId] = useState<string | null>(null);

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("No file selected");
      const params = style === "GRID" ? gridParams : halftoneParams;
      console.log(`[submit] style=${style} params=`, params);
      return createJob(file, style, { ...params });
    },
    onSuccess: (data) => {
      setJobId(data.jobId);
    },
  });

  // Poll for status while job is active
  const statusQuery = useQuery({
    queryKey: ["job-status", jobId],
    queryFn: () => getJobStatus(jobId!),
    enabled: !!jobId,
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      if (state === "COMPLETED" || state === "FAILED") return false;
      return 1000;
    },
  });

  const isProcessing = !!jobId && !["COMPLETED", "FAILED"].includes(statusQuery.data?.state ?? "");
  const isComplete = statusQuery.data?.state === "COMPLETED";
  const isFailed = statusQuery.data?.state === "FAILED";

  // ── Actions ─────────────────────────────────────────────────────
  const handleGenerate = useCallback(() => {
    submitMutation.mutate();
  }, [submitMutation]);

  const handleReset = useCallback(() => {
    setJobId(null);
    setFile(null);
    submitMutation.reset();
  }, [submitMutation]);

  // Go back to the form with the same image so user can tweak settings
  const handleNewGeneration = useCallback(() => {
    setJobId(null);
    submitMutation.reset();
  }, [submitMutation]);

  // Refine: create a new job with refined=true from the current completed job
  const refineMutation = useMutation({
    mutationFn: async () => {
      if (!jobId) throw new Error("No job to refine");
      return refineJob(jobId);
    },
    onSuccess: (data) => {
      setJobId(data.jobId);
    },
  });

  const handleRefine = useCallback(() => {
    refineMutation.mutate();
  }, [refineMutation]);

  // Determine if the current result can be refined (GRID + not already refined)
  const canRefine = isComplete
    && statusQuery.data?.style === "GRID"
    && !(statusQuery.data?.params as Record<string, unknown> | null)?.refined;

  // ── Render ──────────────────────────────────────────────────────
  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="text-center">
        <h2 className="text-3xl font-bold tracking-tight text-gray-900">
          Transform Your Photos
        </h2>
        <p className="mt-2 text-gray-500">
          Upload an image, pick a style, adjust settings, and generate art
        </p>
      </div>

      {/* Result view */}
      {isComplete && statusQuery.data?.resultUrl && (
        <>
          <ResultView
            resultUrl={statusQuery.data.resultUrl}
            palette={statusQuery.data.palette}
            paintByNumbersUrl={statusQuery.data.paintByNumbersUrl}
            canRefine={canRefine}
            isRefining={refineMutation.isPending}
            onRefine={handleRefine}
          />
          <div className="flex justify-center gap-3">
            <button className="btn-secondary" onClick={handleNewGeneration}>
              <RotateCcw className="h-4 w-4" />
              Regenerate with same image
            </button>
            <button className="btn-secondary" onClick={handleReset}>
              Start fresh
            </button>
          </div>
        </>
      )}

      {/* Error */}
      {(isFailed || submitMutation.isError) && (
        <div className="card border-red-200 bg-red-50 text-red-700">
          <p className="text-sm font-medium">Something went wrong</p>
          <p className="mt-1 text-xs">
            {statusQuery.data?.errorMessage ||
              (submitMutation.error as Error)?.message ||
              "Unknown error"}
          </p>
          <button className="btn-secondary mt-3" onClick={handleReset}>
            Try again
          </button>
        </div>
      )}

      {/* Progress */}
      {isProcessing && statusQuery.data && (
        <div className="card">
          <ProgressBar
            progress={statusQuery.data.progress}
            state={statusQuery.data.state}
          />
        </div>
      )}

      {/* Upload + Config (hide when processing/complete) */}
      {!isProcessing && !isComplete && (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Left column: upload & style */}
          <div className="space-y-6">
            <div>
              <h3 className="mb-3 text-sm font-semibold text-gray-900">
                1. Upload Image
              </h3>
              <ImageDropzone
                file={file}
                onFileSelect={setFile}
                previewUrl={previewUrl}
              />
            </div>
            <div>
              <h3 className="mb-3 text-sm font-semibold text-gray-900">
                2. Choose Style
              </h3>
              <StyleSelector selected={style} onChange={setStyle} />
            </div>
          </div>

          {/* Right column: params & generate button */}
          <div className="space-y-6">
            <div>
              <h3 className="mb-3 text-sm font-semibold text-gray-900">
                3. Adjust Settings
              </h3>
              {style === "GRID" ? (
                <ParamSliders
                  style="GRID"
                  params={gridParams}
                  onChange={setGridParams}
                />
              ) : (
                <ParamSliders
                  style="HALFTONE"
                  params={halftoneParams}
                  onChange={setHalftoneParams}
                />
              )}
            </div>

            <button
              className="btn-primary w-full"
              disabled={!file || submitMutation.isPending}
              onClick={handleGenerate}
            >
              {submitMutation.isPending ? (
                <>
                  <svg
                    className="h-4 w-4 animate-spin"
                    viewBox="0 0 24 24"
                    fill="none"
                  >
                    <circle
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                      className="opacity-25"
                    />
                    <path
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                      fill="currentColor"
                      className="opacity-75"
                    />
                  </svg>
                  Uploading…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Art
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
