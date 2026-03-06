"use client";

import type { AttestationInfo } from "@/lib/types/attestation";

interface AttestationIndicatorProps {
  attestation: AttestationInfo;
  onRetry?: () => void;
}

export function AttestationIndicator({
  attestation,
  onRetry,
}: AttestationIndicatorProps) {
  const { status } = attestation;

  if (status === "connecting") {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-gray-600" />
        <span>Verifying enclave...</span>
      </div>
    );
  }

  if (status === "verified") {
    return (
      <div className="group relative flex items-center gap-2 text-sm text-green-700">
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
          />
        </svg>
        <span className="font-medium">Enclave Verified</span>

        {/* Export attestation evidence for compliance (NFR-C1) */}
        <button
          onClick={() => {
            const evidence = {
              tool: "ClearContract",
              attestationType: "Intel TDX (DCAP)",
              teeType: attestation.teeType,
              tcbStatus: attestation.tcbStatus,
              modelHashPrefix: attestation.modelHashPrefix,
              verifiedAt: attestation.verifiedAt,
              policyName: attestation.policyName,
              dataLifecycle: {
                parsing: "Client-side only (browser memory)",
                transit:
                  "aTLS (TLS 1.3 + TDX attestation + EKM binding)",
                processing:
                  "Inside Intel TDX TEE (hardware-isolated RAM)",
                retention: "Zero — TEE memory cleared after session",
              },
              complianceStatement:
                "This attestation evidence demonstrates that documents were processed inside an Intel TDX Trusted Execution Environment. Plaintext existed only in the attorney's browser and inside the verified TEE. No third party — including the platform operator — had access to document content.",
            };
            const blob = new Blob([JSON.stringify(evidence, null, 2)], {
              type: "application/json",
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `clearcontract-attestation-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
          }}
          className="ml-2 text-xs underline hover:text-green-900"
        >
          Export Evidence
        </button>

        {/* Hover tooltip showing TEE details (FR6) */}
        <div className="absolute left-0 top-full z-50 mt-2 hidden w-64 rounded-md border border-gray-200 bg-white p-3 text-xs text-gray-600 shadow-lg group-hover:block">
          <div className="space-y-1">
            <div>
              <span className="font-medium">TEE Type:</span>{" "}
              {attestation.teeType}
            </div>
            <div>
              <span className="font-medium">TCB Status:</span>{" "}
              {attestation.tcbStatus}
            </div>
            <div>
              <span className="font-medium">Model Hash:</span>{" "}
              {attestation.modelHashPrefix
                ? `${attestation.modelHashPrefix}...`
                : "\u2014"}
            </div>
            <div>
              <span className="font-medium">Verified:</span>{" "}
              {attestation.verifiedAt
                ? new Date(attestation.verifiedAt).toLocaleString()
                : "\u2014"}
            </div>
            <div>
              <span className="font-medium">Policy:</span>{" "}
              {attestation.policyName}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (status === "failed") {
    return (
      <div className="flex items-center gap-2 text-sm text-red-700">
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.068 16.5c-.77.833.192 2.5 1.732 2.5z"
          />
        </svg>
        <span className="font-medium">
          Attestation Failed — Do Not Upload
        </span>
        {onRetry && (
          <button
            onClick={onRetry}
            className="ml-2 text-xs underline hover:text-red-900"
          >
            Retry
          </button>
        )}
        {attestation.error && (
          <span className="ml-2 text-xs text-red-500">
            ({attestation.error})
          </span>
        )}
      </div>
    );
  }

  // disconnected state
  return null;
}
