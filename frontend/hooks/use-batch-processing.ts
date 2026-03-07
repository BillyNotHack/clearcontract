"use client";

import { useState, useCallback, useRef } from "react";
import type { BatchItem, BatchState } from "@/lib/types/batch";
import type { AnalysisResult } from "@/lib/types/analysis";
import { computeRiskCounts } from "@/lib/types/analysis";
import { parseDocument } from "@/lib/document-parser";
import { analyzeDocument } from "@/lib/analysis-client";

const STORAGE_KEY = "clearcontract-batch-progress";

export interface UseBatchProcessingReturn {
  state: BatchState;
  addFiles: (files: File[]) => void;
  startProcessing: (fetchImpl: typeof fetch) => Promise<void>;
  stopProcessing: () => void;
  removeItem: (id: string) => void;
  clearAll: () => void;
  getItem: (id: string) => BatchItem | undefined;
}

function loadSavedState(): BatchState {
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Restore completed items only (File objects can't be serialized)
        return {
          items:
            parsed.items?.map((item: BatchItem) => ({
              ...item,
              // File objects cannot be restored from localStorage
              file: null as unknown as File,
              // Only keep completed items as-is; reset others to queued
              status: item.status === "complete" ? "complete" : "queued",
            })) ?? [],
          currentIndex: -1,
          isProcessing: false,
        };
      }
    } catch {
      /* ignore corrupt storage */
    }
  }
  return { items: [], currentIndex: -1, isProcessing: false };
}

export function useBatchProcessing(): UseBatchProcessingReturn {
  const [state, setState] = useState<BatchState>(loadSavedState);
  const abortRef = useRef<AbortController | null>(null);
  // Keep a ref to items so startProcessing can always read the latest
  // regardless of React 19 concurrent rendering deferral.
  const itemsRef = useRef<BatchItem[]>(state.items);

  const saveBatchProgress = useCallback((items: BatchItem[]) => {
    try {
      const serializable = items.map((item) => {
        // Strip originalText from clauses to avoid storing sensitive legal text
        // in unencrypted browser storage. Resumed batch items won't have
        // originalText for export — the user can re-process if needed.
        const sanitizedAnalysis = item.analysis
          ? {
              ...item.analysis,
              clauses: item.analysis.clauses.map((c) => ({
                ...c,
                originalText: "",
              })),
            }
          : null;

        return {
          id: item.id,
          file: null,
          status: item.status,
          parsedDocument: null, // ParsedDocument contains ArrayBuffer, skip
          analysis: sanitizedAnalysis,
          riskCounts: item.riskCounts,
          error: item.error,
          startedAt: item.startedAt,
          completedAt: item.completedAt,
        };
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ items: serializable }));
    } catch {
      /* ignore storage errors */
    }
  }, []);

  const addFiles = useCallback((files: File[]) => {
    setState((prev) => {
      const newItems: BatchItem[] = files.map((file, i) => ({
        id: `batch-${Date.now()}-${i}`,
        file,
        status: "queued" as const,
        parsedDocument: null,
        analysis: null,
        riskCounts: null,
        error: null,
        startedAt: null,
        completedAt: null,
      }));
      const updated = [...prev.items, ...newItems];
      itemsRef.current = updated;
      return { ...prev, items: updated };
    });
  }, []);

  const startProcessing = useCallback(
    async (fetchImpl: typeof fetch) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      // Read items from the ref (always up-to-date, unlike setState updater
      // which may be deferred in React 19 concurrent rendering).
      const currentItems = itemsRef.current;
      setState((prev) => ({ ...prev, isProcessing: true }));

      for (let i = 0; i < currentItems.length; i++) {
        if (controller.signal.aborted) break;
        const item = currentItems[i];
        if (item.status === "complete") continue;
        if (!item.file) continue; // Can't process without a File reference

        // Update status to parsing
        setState((prev) => {
          const items = [...prev.items];
          items[i] = {
            ...items[i],
            status: "parsing",
            startedAt: new Date().toISOString(),
          };
          return { ...prev, items, currentIndex: i };
        });

        try {
          // Parse document in the browser
          const parsed = await parseDocument(item.file);

          if (controller.signal.aborted) break;

          // Update status to processing
          setState((prev) => {
            const items = [...prev.items];
            items[i] = { ...items[i], status: "processing", parsedDocument: parsed };
            return { ...prev, items };
          });

          // Analyze via aTLS channel
          let result: AnalysisResult | undefined;
          for await (const event of analyzeDocument(parsed.text, {
            fetchImpl,
            signal: controller.signal,
          })) {
            if (event.type === "complete") {
              result = event.result;
            } else if (event.type === "error") {
              throw new Error(event.error);
            }
          }

          if (result) {
            const riskCounts = computeRiskCounts(result.clauses);
            setState((prev) => {
              const items = [...prev.items];
              items[i] = {
                ...items[i],
                status: "complete",
                analysis: result!,
                riskCounts,
                completedAt: new Date().toISOString(),
              };
              saveBatchProgress(items);
              return { ...prev, items };
            });
          }
        } catch (err) {
          if (!controller.signal.aborted) {
            setState((prev) => {
              const items = [...prev.items];
              items[i] = {
                ...items[i],
                status: "error",
                error: err instanceof Error ? err.message : "Processing failed",
              };
              return { ...prev, items };
            });
          }
        }
      }

      setState((prev) => ({ ...prev, isProcessing: false, currentIndex: -1 }));
    },
    [saveBatchProgress],
  );

  const stopProcessing = useCallback(() => {
    abortRef.current?.abort();
    setState((prev) => ({ ...prev, isProcessing: false, currentIndex: -1 }));
  }, []);

  const removeItem = useCallback((id: string) => {
    setState((prev) => {
      const updated = prev.items.filter((item) => item.id !== id);
      itemsRef.current = updated;
      return { ...prev, items: updated };
    });
  }, []);

  const clearAll = useCallback(() => {
    abortRef.current?.abort();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    itemsRef.current = [];
    setState({ items: [], currentIndex: -1, isProcessing: false });
  }, []);

  const getItem = useCallback(
    (id: string) => state.items.find((item) => item.id === id),
    [state.items],
  );

  return { state, addFiles, startProcessing, stopProcessing, removeItem, clearAll, getItem };
}
