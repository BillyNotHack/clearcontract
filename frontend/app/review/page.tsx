"use client";

import { useCallback, useRef } from "react";
import { useAttestation } from "@/hooks/use-attestation";
import { useDocumentUpload } from "@/hooks/use-document-upload";
import { useAnalysis } from "@/hooks/use-analysis";
import { useRedlineDecisions } from "@/hooks/use-redline-decisions";
import { AttestationIndicator } from "@/components/attestation-indicator";
import { DocumentUpload } from "@/components/document-upload";
import { ReviewLayout } from "@/components/review-layout";
import { SubscriptionGate } from "@/components/subscription-gate";
import {
  createAtlasClient,
  getPolicy,
  getAtlasProxyUrl,
  deriveTargetHost,
} from "@/lib/atlas-client";

// Test mode can ONLY be activated in non-production builds (dev/test).
const ATTESTATION_TEST_MODE =
  process.env.NODE_ENV !== "production" &&
  process.env.NEXT_PUBLIC_ATTESTATION_TEST_MODE === "true";

export default function ReviewPage() {
  const { attestation, isVerified, retry } = useAttestation();
  const upload = useDocumentUpload(isVerified);
  const analysis = useAnalysis();
  const redlines = useRedlineDecisions();
  const atlasFetchRef = useRef<typeof fetch | null>(null);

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
    const fetchFn = await createAtlasClient({ proxyUrl, targetHost, policy });
    atlasFetchRef.current = fetchFn;
    return fetchFn;
  }, []);

  const handleFileUploaded = useCallback(
    async (file: File) => {
      await upload.handleFile(file);
    },
    [upload]
  );

  const handleAnalyze = useCallback(async () => {
    if (!upload.document) return;
    try {
      const fetchImpl = await getAtlasFetch();
      await analysis.analyze(upload.document.text, fetchImpl);
    } catch {
      // Error is handled by the analysis hook
    }
  }, [upload.document, analysis, getAtlasFetch]);

  const handleBack = useCallback(() => {
    upload.reset();
    analysis.reset();
  }, [upload, analysis]);

  // If analysis is complete, show the review layout
  if (analysis.result && upload.document) {
    return (
      <ReviewLayout
        document={upload.document}
        result={analysis.result}
        attestation={attestation}
        onRetryAttestation={retry}
        decisions={redlines.decisions}
        onAccept={(id) => redlines.setDecision(id, "accept")}
        onReject={(id) => redlines.setDecision(id, "reject")}
        onModify={(id, text) => redlines.setDecision(id, "modify", text)}
        onReset={redlines.resetDecision}
        onAcceptAll={redlines.acceptAll}
        onRejectAll={redlines.rejectAll}
        onBack={handleBack}
      />
    );
  }

  // Upload/analysis workflow
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 p-8">
      <div className="w-full max-w-2xl space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900">Review a Contract</h1>
          <p className="mt-2 text-sm text-gray-600">
            Upload a document for AI-powered risk analysis in a verified enclave.
          </p>
        </div>

        <AttestationIndicator attestation={attestation} onRetry={retry} />

        <SubscriptionGate>
          <DocumentUpload
            isVerified={isVerified}
            state={upload.state}
            error={upload.error}
            document={upload.document}
            onFile={handleFileUploaded}
            onReset={upload.reset}
          />

          {/* Analysis trigger */}
          {upload.state === "done" && upload.document && !analysis.isAnalyzing && !analysis.result && (
            <div className="text-center">
              <button
                onClick={handleAnalyze}
                className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-medium text-white hover:bg-blue-700"
              >
                Analyze Contract
              </button>
            </div>
          )}

          {/* Analysis progress */}
          {analysis.isAnalyzing && analysis.progress && (
            <div className="text-center" role="status" aria-live="polite">
              <span
                className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600"
                aria-hidden="true"
              />
              <p className="mt-2 text-sm text-gray-600">
                Analyzing document... ({analysis.progress.tokensReceived} chunks received)
              </p>
            </div>
          )}

          {/* Analysis error */}
          {analysis.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-center">
              <p className="text-sm font-medium text-red-800">Analysis Error</p>
              <p className="mt-1 text-sm text-red-600">{analysis.error}</p>
              <button
                onClick={handleAnalyze}
                className="mt-3 text-sm text-red-700 underline hover:text-red-900"
              >
                Retry
              </button>
            </div>
          )}
        </SubscriptionGate>

        {/* Footer disclaimer */}
        <p className="text-center text-xs text-gray-400">
          ClearContract surfaces risks. The attorney makes every decision.
        </p>
      </div>
    </div>
  );
}
