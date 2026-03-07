"use client";

import { useState } from "react";
import type { AnalyzedClause, RedlineDecision } from "@/lib/types/analysis";
import { RiskBadge } from "./risk-badge";
import { InlineEditor } from "./inline-editor";

interface RedlineCardProps {
  clause: AnalyzedClause;
  decision?: RedlineDecision;
  onAccept: (clauseId: string) => void;
  onReject: (clauseId: string) => void;
  onModify: (clauseId: string, text: string) => void;
  onReset: (clauseId: string) => void;
}

export function RedlineCard({
  clause,
  decision,
  onAccept,
  onReject,
  onModify,
  onReset,
}: RedlineCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const clauseLabel = `${clause.section} ${clause.name}`;
  const status = decision?.decision ?? "pending";

  if (!clause.redline) return null;

  return (
    <div
      className={`rounded-lg border p-4 ${
        status === "accept"
          ? "border-green-200 bg-green-50"
          : status === "reject"
            ? "border-red-200 bg-red-50"
            : "border-gray-200 bg-white"
      }`}
    >
      {/* Header */}
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-gray-500">{clause.section}</span>
          <span className="text-sm font-semibold text-gray-900">{clause.name}</span>
          <RiskBadge level={clause.riskLevel} />
        </div>
        {status !== "pending" && (
          <button
            onClick={() => onReset(clause.id)}
            className="text-xs text-gray-500 underline hover:text-gray-700"
            aria-label={`Reset decision for ${clauseLabel}`}
          >
            Reset
          </button>
        )}
      </div>

      {/* Original vs Suggested text */}
      <div className="mb-3 space-y-2">
        <div className="rounded bg-red-50 p-3">
          <p className="mb-1 text-xs font-medium text-red-600">Original</p>
          <p className="text-sm text-red-900">{clause.originalText}</p>
        </div>
        <div className="rounded bg-green-50 p-3">
          <p className="mb-1 text-xs font-medium text-green-600">Suggested</p>
          <p className="text-sm text-green-900">{clause.redline.suggestedText}</p>
        </div>
        {status === "modify" && decision?.modifiedText && (
          <div className="rounded bg-blue-50 p-3">
            <p className="mb-1 text-xs font-medium text-blue-600">Your Modification</p>
            <p className="text-sm text-blue-900">{decision.modifiedText}</p>
          </div>
        )}
      </div>

      {/* Rationale and negotiation note */}
      <div className="mb-3 space-y-1 text-sm text-gray-600">
        <p>
          <span className="font-medium">Rationale:</span> {clause.redline.rationale}
        </p>
        <p>
          <span className="font-medium">Negotiation Note:</span> {clause.redline.negotiationNote}
        </p>
      </div>

      {/* Status indicator */}
      {status === "accept" && (
        <p className="mb-3 flex items-center gap-1 text-sm font-medium text-green-700">
          <span aria-hidden="true">&#x2713;</span> Accepted
        </p>
      )}
      {status === "reject" && (
        <p className="mb-3 flex items-center gap-1 text-sm font-medium text-red-700">
          <span aria-hidden="true">&#x2717;</span> Rejected
        </p>
      )}
      {status === "modify" && !isEditing && (
        <p className="mb-3 flex items-center gap-1 text-sm font-medium text-blue-700">
          <span aria-hidden="true">&#x270E;</span> Modified
        </p>
      )}

      {/* Action buttons */}
      {!isEditing && (
        <div className="flex gap-2">
          <button
            onClick={() => onAccept(clause.id)}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              status === "accept"
                ? "bg-green-600 text-white"
                : "bg-green-100 text-green-700 hover:bg-green-200"
            }`}
            aria-label={`Accept redline for ${clauseLabel}`}
          >
            Accept
          </button>
          <button
            onClick={() => onReject(clause.id)}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              status === "reject"
                ? "bg-red-600 text-white"
                : "bg-red-100 text-red-700 hover:bg-red-200"
            }`}
            aria-label={`Reject redline for ${clauseLabel}`}
          >
            Reject
          </button>
          <button
            onClick={() => setIsEditing(true)}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              status === "modify"
                ? "bg-blue-600 text-white"
                : "bg-blue-100 text-blue-700 hover:bg-blue-200"
            }`}
            aria-label={`Modify redline for ${clauseLabel}`}
          >
            Modify
          </button>
        </div>
      )}

      {/* Inline editor */}
      {isEditing && (
        <InlineEditor
          initialText={decision?.modifiedText ?? clause.redline.suggestedText}
          clauseLabel={clauseLabel}
          onSave={(text) => {
            onModify(clause.id, text);
            setIsEditing(false);
          }}
          onCancel={() => setIsEditing(false)}
        />
      )}
    </div>
  );
}
