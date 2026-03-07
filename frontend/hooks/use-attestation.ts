"use client";

import { useState, useEffect, useCallback } from "react";
import type { AttestationInfo } from "@/lib/types/attestation";
import { INITIAL_ATTESTATION } from "@/lib/types/attestation";

// Test mode can ONLY be activated in non-production builds (dev/test).
// This ensures the bypass code is dead code in production builds.
const ATTESTATION_TEST_MODE =
  process.env.NODE_ENV !== "production" &&
  process.env.NEXT_PUBLIC_ATTESTATION_TEST_MODE === "true";

/**
 * Hook that manages attestation state.
 * Initiates aTLS connection on mount and exposes verification status.
 *
 * CRITICAL SECURITY: The `isVerified` flag gates all upload functionality.
 * When false, no document data can be transmitted.
 */
export function useAttestation() {
  const [attestation, setAttestation] =
    useState<AttestationInfo>(INITIAL_ATTESTATION);

  const initAttestation = useCallback(async () => {
    setAttestation({ ...INITIAL_ATTESTATION, status: "connecting" });

    // Test mode: auto-verify attestation for E2E testing (only in non-production builds).
    if (ATTESTATION_TEST_MODE) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      setAttestation({
        status: "verified",
        teeType: "Intel TDX (test mode)",
        tcbStatus: "UpToDate",
        modelHashPrefix: null,
        verifiedAt: new Date().toISOString(),
        policyName: "development",
        error: null,
      });
      return;
    }

    try {
      // Import Atlas client dynamically (heavy WASM dependency)
      const {
        warmupAtlasConnection,
        getPolicy,
        getAtlasProxyUrl,
        deriveTargetHost,
      } = await import("@/lib/atlas-client");

      const proxyUrl = getAtlasProxyUrl();
      if (!proxyUrl) {
        throw new Error("Atlas proxy URL not configured");
      }

      const baseUrl = process.env.NEXT_PUBLIC_ATTESTATION_BASE_URL ?? "";
      const targetHost = deriveTargetHost(baseUrl);
      const policy = getPolicy();

      const result = await warmupAtlasConnection({
        proxyUrl,
        targetHost,
        policy,
      });

      setAttestation({
        status: "verified",
        teeType: result.teeType ?? "Intel TDX",
        tcbStatus: result.tcbStatus ?? "UpToDate",
        modelHashPrefix: null, // Model hash not available from warmup
        verifiedAt: new Date().toISOString(),
        policyName: policy.app_compose ? "clearcontract-v1.0" : "development",
        error: null,
      });
    } catch (error) {
      setAttestation({
        status: "failed",
        teeType: null,
        tcbStatus: null,
        modelHashPrefix: null,
        verifiedAt: null,
        policyName: null,
        error:
          error instanceof Error
            ? error.message
            : "Attestation verification failed",
      });
    }
  }, []);

  useEffect(() => {
    initAttestation();
  }, [initAttestation]);

  return {
    attestation,
    isVerified: attestation.status === "verified",
    isConnecting: attestation.status === "connecting",
    isFailed: attestation.status === "failed",
    retry: initAttestation,
  };
}
