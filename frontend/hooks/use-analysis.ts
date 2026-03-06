"use client";

import { useState, useCallback, useRef } from "react";
import type { AnalysisResult } from "@/lib/types/analysis";
import type { DocumentType } from "@/lib/types/document";
import type { AnalysisProgress } from "@/lib/analysis-client";
import { analyzeDocument } from "@/lib/analysis-client";

interface UseAnalysisReturn {
  result: AnalysisResult | null;
  error: string | null;
  progress: AnalysisProgress | null;
  isAnalyzing: boolean;
  analyze: (
    documentText: string,
    fetchImpl: typeof fetch,
    documentTypeOverride?: DocumentType
  ) => Promise<void>;
  reset: () => void;
}

export function useAnalysis(): UseAnalysisReturn {
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const analyze = useCallback(
    async (
      documentText: string,
      fetchImpl: typeof fetch,
      documentTypeOverride?: DocumentType
    ) => {
      // Abort any previous analysis
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setResult(null);
      setError(null);
      setProgress(null);
      setIsAnalyzing(true);

      try {
        for await (const event of analyzeDocument(documentText, {
          fetchImpl,
          signal: controller.signal,
          documentTypeOverride,
        })) {
          if (controller.signal.aborted) break;

          if (event.type === "progress") {
            setProgress(event.progress);
          } else if (event.type === "complete") {
            setResult(event.result);
          } else if (event.type === "error") {
            setError(event.error);
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Analysis failed unexpectedly"
          );
        }
      } finally {
        setIsAnalyzing(false);
        setProgress(null);
      }
    },
    []
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setResult(null);
    setError(null);
    setProgress(null);
    setIsAnalyzing(false);
  }, []);

  return { result, error, progress, isAnalyzing, analyze, reset };
}
