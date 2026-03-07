"use client";

import { useState } from "react";
import Markdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import type { AnalysisResult } from "@/lib/types/analysis";
import { RiskBadge } from "./risk-badge";

interface SummaryTabProps {
  result: AnalysisResult;
}

export function SummaryTab({ result }: SummaryTabProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const textarea = document.createElement("textarea");
      textarea.value = result.summary;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header with risk and metadata */}
      <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 p-4">
        <div className="flex items-center gap-3">
          <RiskBadge level={result.overallRisk} />
          <span className="text-sm text-gray-600">
            {result.documentType.replace(/_/g, " ")} · Analyzed{" "}
            {new Date(result.analyzedAt).toLocaleString()}
          </span>
        </div>
        <button
          onClick={handleCopy}
          className="rounded bg-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-300"
          aria-label="Copy executive summary to clipboard"
        >
          {copied ? "Copied!" : "Copy Summary"}
        </button>
      </div>

      {/* Summary text */}
      <div className="prose prose-sm max-w-none rounded-lg border border-gray-200 bg-white p-6">
        <h3 className="text-lg font-semibold text-gray-900">Executive Summary</h3>
        <Markdown rehypePlugins={[rehypeSanitize]}>{result.summary}</Markdown>
      </div>
    </div>
  );
}
