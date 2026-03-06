"use client";

import { useState, useCallback, useEffect } from "react";
import type { ParsedDocument } from "@/lib/types/document";
import { parseDocument, DocumentParseError } from "@/lib/document-parser";

export type UploadState = "disabled" | "ready" | "parsing" | "done" | "error";

export interface UseDocumentUploadReturn {
  state: UploadState;
  document: ParsedDocument | null;
  error: string | null;
  handleFile: (file: File) => Promise<void>;
  reset: () => void;
}

/**
 * Hook that manages document upload state.
 * All parsing is in-browser — no network operations.
 *
 * CRITICAL SECURITY: When `isVerified` is false, `handleFile` is a no-op
 * and `state` is forced to "disabled".
 */
export function useDocumentUpload(isVerified: boolean): UseDocumentUploadReturn {
  const [state, setState] = useState<UploadState>(isVerified ? "ready" : "disabled");
  const [document, setDocument] = useState<ParsedDocument | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isVerified && state === "disabled") {
      setState("ready");
    } else if (!isVerified && state !== "parsing" && state !== "disabled") {
      setState("disabled");
      setDocument(null);
      setError(null);
    }
  }, [isVerified, state]);

  const handleFile = useCallback(
    async (file: File) => {
      if (!isVerified) return; // SECURITY: never process without attestation

      setState("parsing");
      setError(null);

      try {
        const parsed = await parseDocument(file);
        setDocument(parsed);
        setState("done");
      } catch (err) {
        const message =
          err instanceof DocumentParseError
            ? err.message
            : "Failed to parse document. Please try a different file.";
        setError(message);
        setState("error");
      }
    },
    [isVerified]
  );

  const reset = useCallback(() => {
    setDocument(null);
    setError(null);
    setState(isVerified ? "ready" : "disabled");
  }, [isVerified]);

  return { state, document, error, handleFile, reset };
}
