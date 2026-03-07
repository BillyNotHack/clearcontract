"use client";

import { useRef, useState, useCallback } from "react";

interface BatchUploadProps {
  isVerified: boolean;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}

export function BatchUpload({ isVerified, onFiles, disabled }: BatchUploadProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      if (!isVerified || disabled) return;
      const files = Array.from(e.dataTransfer.files).filter(
        (f) => f.name.endsWith(".pdf") || f.name.endsWith(".docx"),
      );
      if (files.length > 0) onFiles(files);
    },
    [isVerified, disabled, onFiles],
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (isVerified && !disabled) setIsDragOver(true);
    },
    [isVerified, disabled],
  );

  const handleDragLeave = useCallback(() => setIsDragOver(false), []);

  const handleClick = useCallback(() => {
    if (!isVerified || disabled) return;
    fileInputRef.current?.click();
  }, [isVerified, disabled]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleClick();
      }
    },
    [handleClick],
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      if (files.length > 0) onFiles(files);
      e.target.value = "";
    },
    [onFiles],
  );

  if (!isVerified) {
    return (
      <div
        className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-200 bg-gray-50 p-12 text-center text-gray-400"
        role="button"
        tabIndex={0}
        aria-label="Upload multiple contract documents"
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

  return (
    <div
      className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-12 text-center transition-colors ${
        isDragOver
          ? "border-blue-400 bg-blue-50"
          : "border-gray-300 bg-white hover:border-gray-400 hover:bg-gray-50"
      }`}
      role="button"
      tabIndex={0}
      aria-label="Upload multiple contract documents"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx"
        multiple
        onChange={handleChange}
        className="hidden"
        aria-hidden="true"
        data-testid="batch-file-input"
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
        <span className="font-medium text-gray-800">Drop contracts here</span> or click to browse
      </p>
      <p className="mt-1 text-xs text-gray-400">PDF or DOCX &middot; Multiple files supported</p>
    </div>
  );
}
