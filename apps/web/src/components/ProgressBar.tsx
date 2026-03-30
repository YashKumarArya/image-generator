"use client";

interface Props {
  progress: number;
  state: string;
}

export function ProgressBar({ progress, state }: Props) {
  const label =
    state === "QUEUED"
      ? "Waiting in queue…"
      : state === "PROCESSING"
      ? `Processing… ${progress}%`
      : state === "COMPLETED"
      ? "Done!"
      : state === "FAILED"
      ? "Failed"
      : state;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium text-gray-700">{label}</span>
        <span className="tabular-nums text-gray-500">{progress}%</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-gray-200">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            state === "FAILED"
              ? "bg-red-500"
              : state === "COMPLETED"
              ? "bg-green-500"
              : "bg-brand-500"
          }`}
          style={{ width: `${Math.min(progress, 100)}%` }}
        />
      </div>
    </div>
  );
}
