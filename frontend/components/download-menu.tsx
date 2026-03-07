"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import type { AnalysisResult, RedlineDecision } from "@/lib/types/analysis";

interface DownloadMenuProps {
  result: AnalysisResult;
  decisions: Record<string, RedlineDecision>;
  documentName: string;
  originalText: string;
}

type ExportItem = "pdf" | "redlined" | "clean";

export function DownloadMenu({ result, decisions, documentName, originalText }: DownloadMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState<ExportItem | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOpen]);

  const triggerDownload = useCallback((blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleExport = useCallback(async (item: ExportItem) => {
    setLoading(item);
    try {
      if (item === "pdf") {
        const { generatePdfReport, getPdfReportFilename } = await import("@/lib/export/pdf-report");
        const blob = await generatePdfReport(result, documentName, decisions);
        triggerDownload(blob, getPdfReportFilename(documentName));
      } else if (item === "redlined") {
        const { generateRedlinedDocx, getRedlinedDocxFilename } = await import("@/lib/export/docx-redlined");
        const blob = await generateRedlinedDocx(result, documentName, decisions, originalText);
        triggerDownload(blob, getRedlinedDocxFilename(documentName));
      } else if (item === "clean") {
        const { generateCleanDocx, getCleanDocxFilename } = await import("@/lib/export/docx-clean");
        const blob = await generateCleanDocx(result, documentName, decisions, originalText);
        triggerDownload(blob, getCleanDocxFilename(documentName));
      }
    } catch (err) {
      console.error(`Export failed for ${item}:`, err);
    } finally {
      setLoading(null);
      setIsOpen(false);
    }
  }, [result, decisions, documentName, originalText, triggerDownload]);

  const items: { id: ExportItem; label: string }[] = [
    { id: "pdf", label: "Risk Report (PDF)" },
    { id: "redlined", label: "Redlined Document (DOCX)" },
    { id: "clean", label: "Clean Document (DOCX)" },
  ];

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 rounded bg-gray-800 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
        aria-expanded={isOpen}
        aria-haspopup="true"
      >
        Download
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute right-0 z-50 mt-1 w-56 rounded-md border border-gray-200 bg-white shadow-lg" role="menu">
          {items.map((item) => (
            <button
              key={item.id}
              onClick={() => handleExport(item.id)}
              disabled={loading !== null}
              className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              role="menuitem"
            >
              {item.label}
              {loading === item.id && (
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-gray-600" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
