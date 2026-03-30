"use client";

import { useState } from "react";
import { Download, Copy, Check, Palette, Wand2 } from "lucide-react";
import { resolveResultUrl } from "@/lib/api";
import type { PaletteEntry } from "@/lib/api";

interface Props {
  resultUrl: string;
  palette?: PaletteEntry[] | null;
  paintByNumbersUrl?: string | null;
  /** Show Refine button (only for GRID jobs that are not already refined) */
  canRefine?: boolean;
  /** Whether refine is currently in progress */
  isRefining?: boolean;
  /** Callback when user clicks Refine */
  onRefine?: () => void;
}

export function ResultView({
  resultUrl,
  palette,
  paintByNumbersUrl,
  canRefine,
  isRefining,
  onRefine,
}: Props) {
  const url = resolveResultUrl(resultUrl);
  const pbnUrl = paintByNumbersUrl ? resolveResultUrl(paintByNumbersUrl) : null;
  const [copiedColor, setCopiedColor] = useState<string | null>(null);

  const handleCopyColor = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedColor(hex);
      setTimeout(() => setCopiedColor(null), 1500);
    } catch {
      // clipboard API may fail in insecure contexts
    }
  };

  return (
    <div className="card space-y-4">
      <h3 className="text-sm font-semibold text-gray-900">Result</h3>
      <div className="overflow-hidden rounded-xl bg-gray-100">
        <img
          src={url}
          alt="Processed result"
          className="mx-auto max-h-[70vh] w-auto object-contain"
        />
      </div>

      {/* Colour palette */}
      {palette && palette.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
            Colours Used ({palette.length})
          </h4>
          <div className="flex flex-wrap gap-2">
            {palette.map((entry) => (
              <button
                key={entry.color}
                type="button"
                title={`${entry.color} — ${entry.count} cell${entry.count !== 1 ? "s" : ""}`}
                onClick={() => handleCopyColor(entry.color)}
                className="group flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs transition-all hover:border-gray-300 hover:shadow-sm"
              >
                <span
                  className="inline-block h-5 w-5 flex-shrink-0 rounded border border-gray-200"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="font-mono text-gray-600 group-hover:text-gray-900">
                  {entry.color}
                </span>
                {copiedColor === entry.color ? (
                  <Check className="h-3 w-3 text-green-500" />
                ) : (
                  <Copy className="h-3 w-3 text-gray-300 opacity-0 group-hover:opacity-100" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex justify-end gap-3">
        {canRefine && onRefine && (
          <button
            onClick={onRefine}
            disabled={isRefining}
            className="btn-secondary"
          >
            {isRefining ? (
              <>
                <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
                  <path d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" fill="currentColor" className="opacity-75" />
                </svg>
                Refining…
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                Refine (fewer colors)
              </>
            )}
          </button>
        )}
        {pbnUrl && (
          <a
            href={pbnUrl}
            download="paint-by-numbers.png"
            className="btn-secondary"
          >
            <Palette className="h-4 w-4" />
            Paint by Numbers
          </a>
        )}
        <a
          href={url}
          download
          className="btn-primary"
        >
          <Download className="h-4 w-4" />
          Download
        </a>
      </div>
    </div>
  );
}
