"use client";

import type { AnalyzedClause, RedlineDecision } from "@/lib/types/analysis";
import { RedlineCard } from "./redline-card";

interface RedlinesTabProps {
  clauses: AnalyzedClause[];
  decisions: Record<string, RedlineDecision>;
  onAccept: (clauseId: string) => void;
  onReject: (clauseId: string) => void;
  onModify: (clauseId: string, text: string) => void;
  onReset: (clauseId: string) => void;
  onAcceptAll: (clauseIds: string[]) => void;
  onRejectAll: (clauseIds: string[]) => void;
}

export function RedlinesTab({
  clauses,
  decisions,
  onAccept,
  onReject,
  onModify,
  onReset,
  onAcceptAll,
  onRejectAll,
}: RedlinesTabProps) {
  const redlineClauses = clauses.filter((c) => c.redline !== null);
  const redlineIds = redlineClauses.map((c) => c.id);

  if (redlineClauses.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 p-8 text-center text-sm text-gray-500">
        No redlines to review. All clauses are within acceptable risk thresholds.
      </div>
    );
  }

  const decidedCount = redlineIds.filter(
    (id) => decisions[id] && decisions[id].decision !== "pending"
  ).length;

  return (
    <div className="space-y-4">
      {/* Header with bulk actions */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-600">
          {decidedCount} of {redlineClauses.length} redlines decided
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => onAcceptAll(redlineIds)}
            className="rounded bg-green-100 px-3 py-1.5 text-sm font-medium text-green-700 hover:bg-green-200"
            aria-label="Accept all redlines"
          >
            Accept All
          </button>
          <button
            onClick={() => onRejectAll(redlineIds)}
            className="rounded bg-red-100 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-200"
            aria-label="Reject all redlines"
          >
            Reject All
          </button>
        </div>
      </div>

      {/* Redline cards */}
      {redlineClauses.map((clause) => (
        <RedlineCard
          key={clause.id}
          clause={clause}
          decision={decisions[clause.id]}
          onAccept={onAccept}
          onReject={onReject}
          onModify={onModify}
          onReset={onReset}
        />
      ))}
    </div>
  );
}
