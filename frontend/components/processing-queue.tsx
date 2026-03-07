"use client";

import type { BatchItem } from "@/lib/types/batch";
import { RiskBadge } from "./risk-badge";

interface ProcessingQueueProps {
  items: BatchItem[];
  onRemove: (id: string) => void;
  onView: (id: string) => void;
}

function StatusIcon({ status }: { status: BatchItem["status"] }) {
  switch (status) {
    case "queued":
      return (
        <svg className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      );
    case "parsing":
      return (
        <svg className="h-5 w-5 animate-spin text-blue-500" fill="none" viewBox="0 0 24 24" aria-hidden="true">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      );
    case "processing":
      return (
        <svg className="h-5 w-5 animate-spin text-indigo-500" fill="none" viewBox="0 0 24 24" aria-hidden="true">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      );
    case "complete":
      return (
        <svg className="h-5 w-5 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      );
    case "error":
      return (
        <svg className="h-5 w-5 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      );
    default:
      return null;
  }
}

function statusLabel(item: BatchItem): string {
  switch (item.status) {
    case "complete":
      return item.analysis?.documentType?.replace(/_/g, " ") ?? "Complete";
    case "error":
      return item.error ?? "Failed";
    case "processing":
      return "Analyzing...";
    case "parsing":
      return "Parsing...";
    case "queued":
    default:
      return "Queued";
  }
}

export function ProcessingQueue({ items, onRemove, onView }: ProcessingQueueProps) {
  if (items.length === 0) return null;

  return (
    <div className="space-y-2" role="list" aria-label="Processing queue">
      {items.map((item) => (
        <div
          key={item.id}
          role="listitem"
          className="flex items-center justify-between rounded-lg border border-gray-200 bg-white px-4 py-3"
        >
          <div className="flex items-center gap-3">
            <StatusIcon status={item.status} />
            <div>
              <p className="text-sm font-medium text-gray-900">{item.file?.name ?? item.id}</p>
              <p className="text-xs text-gray-500">{statusLabel(item)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {item.status === "complete" && item.analysis && (
              <RiskBadge level={item.analysis.overallRisk} />
            )}
            {item.status === "complete" && (
              <button
                onClick={() => onView(item.id)}
                className="text-sm text-blue-600 hover:text-blue-800"
              >
                View
              </button>
            )}
            {(item.status === "queued" || item.status === "error") && (
              <button
                onClick={() => onRemove(item.id)}
                className="text-sm text-gray-400 hover:text-gray-600"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
