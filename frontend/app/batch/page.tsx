"use client";

import { useCallback, useRef, useState } from "react";
import { useAttestation } from "@/hooks/use-attestation";
import { useBatchProcessing } from "@/hooks/use-batch-processing";
import { AttestationIndicator } from "@/components/attestation-indicator";
import { BatchUpload } from "@/components/batch-upload";
import { BatchResultsDashboard } from "@/components/batch-results-dashboard";
import { ProcessingQueue } from "@/components/processing-queue";
import { SubscriptionGate } from "@/components/subscription-gate";
import {
  createAtlasClient,
  getPolicy,
  getAtlasProxyUrl,
  deriveTargetHost,
} from "@/lib/atlas-client";
import { ATTESTATION_TEST_MODE } from "@/lib/test-mode";

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function BatchPage() {
  const { attestation, isVerified, retry } = useAttestation();
  const batch = useBatchProcessing();
  const atlasFetchRef = useRef<typeof fetch | null>(null);
  const [exporting, setExporting] = useState<"csv" | "zip" | null>(null);

  const getAtlasFetch = useCallback(async (): Promise<typeof fetch> => {
    // In test mode, use regular fetch (aTLS WASM not available)
    if (ATTESTATION_TEST_MODE) {
      return fetch;
    }
    if (atlasFetchRef.current) return atlasFetchRef.current;
    const proxyUrl = getAtlasProxyUrl();
    if (!proxyUrl) throw new Error("Atlas proxy URL not configured");
    const baseUrl = process.env.NEXT_PUBLIC_ATTESTATION_BASE_URL ?? "";
    const targetHost = deriveTargetHost(baseUrl);
    const policy = getPolicy();
    const f = await createAtlasClient({ proxyUrl, targetHost, policy });
    atlasFetchRef.current = f as typeof fetch;
    return f as typeof fetch;
  }, []);

  const handleStart = useCallback(async () => {
    const fetchImpl = await getAtlasFetch();
    await batch.startProcessing(fetchImpl);
  }, [batch, getAtlasFetch]);

  const handleView = useCallback(
    (id: string) => {
      const item = batch.getItem(id);
      if (item?.analysis) {
        // TODO: Navigate to single review with this item's result
        console.log("View result for:", item.file?.name ?? id);
      }
    },
    [batch],
  );

  const handleDownload = useCallback(
    (id: string) => {
      const item = batch.getItem(id);
      if (!item?.analysis) return;
      // Single-item download: generate PDF report via lazy import
      (async () => {
        try {
          const { generatePdfReport, getPdfReportFilename } = await import(
            "@/lib/export/pdf-report"
          );
          const blob = await generatePdfReport(item.analysis!, item.file?.name ?? id, {});
          triggerDownload(blob, getPdfReportFilename(item.file?.name ?? id));
        } catch (err) {
          console.error("Download failed:", err);
        }
      })();
    },
    [batch],
  );

  const handleExportCsv = useCallback(async () => {
    setExporting("csv");
    try {
      const { generateBatchCsv, getBatchCsvFilename } = await import(
        "@/lib/export/batch-export"
      );
      const csv = generateBatchCsv(batch.state.items);
      const blob = new Blob([csv], { type: "text/csv" });
      triggerDownload(blob, getBatchCsvFilename());
    } catch (err) {
      console.error("CSV export failed:", err);
    } finally {
      setExporting(null);
    }
  }, [batch.state.items]);

  const handleExportZip = useCallback(async () => {
    setExporting("zip");
    try {
      const { generateBatchZip, getBatchZipFilename } = await import(
        "@/lib/export/batch-export"
      );
      const blob = await generateBatchZip(batch.state.items, {});
      triggerDownload(blob, getBatchZipFilename());
    } catch (err) {
      console.error("ZIP export failed:", err);
    } finally {
      setExporting(null);
    }
  }, [batch.state.items]);

  const completedCount = batch.state.items.filter((i) => i.status === "complete").length;
  const totalCount = batch.state.items.length;
  const hasQueued = batch.state.items.some((i) => i.status === "queued");

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900">Batch Contract Review</h1>
          <p className="mt-2 text-sm text-gray-600">
            Upload multiple contracts for sequential AI-powered analysis.
          </p>
        </div>

        <AttestationIndicator attestation={attestation} onRetry={retry} />

        <SubscriptionGate>
          <BatchUpload
            isVerified={isVerified}
            onFiles={batch.addFiles}
            disabled={batch.state.isProcessing}
          />
        </SubscriptionGate>

        {totalCount > 0 && (
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-600">
              {completedCount} of {totalCount} processed
            </p>
            <div className="flex gap-2">
              {!batch.state.isProcessing && hasQueued && (
                <button
                  onClick={handleStart}
                  className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Start Processing
                </button>
              )}
              {batch.state.isProcessing && (
                <button
                  onClick={batch.stopProcessing}
                  className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
                >
                  Stop
                </button>
              )}
              <button
                onClick={batch.clearAll}
                className="rounded bg-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-300"
              >
                Clear All
              </button>
            </div>
          </div>
        )}

        <ProcessingQueue
          items={batch.state.items}
          onRemove={batch.removeItem}
          onView={handleView}
        />

        {completedCount > 0 && (
          <>
            <BatchResultsDashboard
              items={batch.state.items}
              onView={handleView}
              onDownload={handleDownload}
            />

            <div className="flex justify-end gap-2">
              <button
                onClick={handleExportCsv}
                disabled={exporting !== null}
                className="rounded bg-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-300 disabled:opacity-50"
              >
                {exporting === "csv" ? "Exporting..." : "Export CSV"}
              </button>
              <button
                onClick={handleExportZip}
                disabled={exporting !== null}
                className="rounded bg-gray-800 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50"
              >
                {exporting === "zip" ? "Exporting..." : "Export ZIP"}
              </button>
            </div>
          </>
        )}

        <p className="text-center text-xs text-gray-400">
          ClearContract surfaces risks. The attorney makes every decision.
        </p>
      </div>
    </div>
  );
}
