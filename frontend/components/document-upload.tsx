"use client";

import { useRef, useState, useCallback } from "react";
import type { ParsedDocument } from "@/lib/types/document";

interface DocumentUploadProps {
  isVerified: boolean;
  state: "disabled" | "ready" | "parsing" | "done" | "error";
  error: string | null;
  document: ParsedDocument | null;
  onFile: (file: File) => void;
  onReset: () => void;
}

export function DocumentUpload({
  isVerified,
  state,
  error,
  document,
  onFile,
  onReset,
}: DocumentUploadProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      if (!isVerified || state === "parsing") return;
      const file = e.dataTransfer.files[0];
      if (file) onFile(file);
    },
    [isVerified, state, onFile]
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (isVerified && state !== "parsing") setIsDragOver(true);
    },
    [isVerified, state]
  );

  const handleDragLeave = useCallback(() => setIsDragOver(false), []);

  const handleClick = useCallback(() => {
    if (!isVerified || state === "parsing") return;
    fileInputRef.current?.click();
  }, [isVerified, state]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleClick();
      }
    },
    [handleClick]
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) onFile(file);
      // Reset input so same file can be re-selected
      e.target.value = "";
    },
    [onFile]
  );

  // DISABLED state
  if (!isVerified) {
    return (
      <div
        className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-200 bg-gray-50 p-12 text-center text-gray-400"
        role="button"
        tabIndex={0}
        aria-label="Upload contract document"
        aria-disabled="true"
      >
        <svg
          className="mx-auto h-12 w-12"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
          />
        </svg>
        <p className="mt-4 text-sm">
          Waiting for enclave verification before upload is enabled...
        </p>
      </div>
    );
  }

  // DONE state — show parsed document summary
  if (state === "done" && document) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-medium text-green-800">{document.fileName}</p>
            <p className="text-sm text-green-600">
              {(document.fileSize / 1024 / 1024).toFixed(1)} MB &middot;{" "}
              {document.pageCount} page{document.pageCount !== 1 ? "s" : ""}{" "}
              &middot; Ready for analysis
            </p>
          </div>
          <button
            onClick={onReset}
            className="text-sm text-green-700 underline hover:text-green-900"
            aria-label="Remove uploaded document and upload a different file"
          >
            Remove
          </button>
        </div>
      </div>
    );
  }

  // ERROR state
  if (state === "error" && error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6">
        <p className="text-sm font-medium text-red-800">Upload Error</p>
        <p className="mt-1 text-sm text-red-600">{error}</p>
        <button
          onClick={onReset}
          className="mt-3 text-sm text-red-700 underline hover:text-red-900"
          aria-label="Dismiss error and try uploading again"
        >
          Try Again
        </button>
      </div>
    );
  }

  // PARSING state
  if (state === "parsing") {
    return (
      <div
        className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-blue-300 bg-blue-50 p-12 text-center"
        role="status"
        aria-live="polite"
      >
        <span
          className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600"
          aria-hidden="true"
        />
        <p className="mt-4 text-sm text-blue-700">
          Parsing document in browser...
        </p>
        <p className="mt-1 text-xs text-blue-500">
          Your document never leaves the browser during parsing.
        </p>
      </div>
    );
  }

  // READY state — active drop zone
  return (
    <div
      className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-12 text-center transition-colors ${
        isDragOver
          ? "border-blue-400 bg-blue-50"
          : "border-gray-300 bg-white hover:border-gray-400 hover:bg-gray-50"
      }`}
      role="button"
      tabIndex={0}
      aria-label="Upload contract document"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
        data-testid="file-input"
      />
      <svg
        className="mx-auto h-12 w-12 text-gray-400"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={1}
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
        />
      </svg>
      <p className="mt-4 text-sm text-gray-600">
        <span className="font-medium text-gray-800">
          Drop your contract here
        </span>{" "}
        or click to browse
      </p>
      <p className="mt-1 text-xs text-gray-400">PDF or DOCX &middot; Max 100 MB</p>
    </div>
  );
}
