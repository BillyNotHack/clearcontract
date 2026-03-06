// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup, waitFor } from "@testing-library/react";

const { mockParseDocument, MockDocumentParseError } = vi.hoisted(() => {
  class MockDocumentParseError extends Error {
    name = "DocumentParseError";
  }
  return {
    mockParseDocument: vi.fn(),
    MockDocumentParseError,
  };
});

vi.mock("@/lib/document-parser", () => ({
  parseDocument: mockParseDocument,
  DocumentParseError: MockDocumentParseError,
}));

import {
  useDocumentUpload,
  type UploadState,
} from "@/hooks/use-document-upload";

const fakeParsed = {
  fileName: "test.pdf",
  mimeType: "application/pdf",
  text: "hello world",
  fileBytes: new ArrayBuffer(8),
  fileSize: 8,
  pageCount: 1,
};

describe("useDocumentUpload", () => {
  beforeEach(() => {
    mockParseDocument.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("returns 'disabled' state when isVerified is false", () => {
    const { result } = renderHook(() => useDocumentUpload(false));
    expect(result.current.state).toBe("disabled");
  });

  it("returns 'ready' state when isVerified is true", () => {
    const { result } = renderHook(() => useDocumentUpload(true));
    expect(result.current.state).toBe("ready");
  });

  it("handleFile is a no-op when isVerified is false", async () => {
    const { result } = renderHook(() => useDocumentUpload(false));

    await act(async () => {
      await result.current.handleFile(new File(["x"], "test.pdf"));
    });

    expect(result.current.state).toBe("disabled");
    expect(mockParseDocument).not.toHaveBeenCalled();
  });

  it("transitions ready -> parsing -> done on successful parse", async () => {
    mockParseDocument.mockResolvedValue(fakeParsed);

    const { result } = renderHook(() => useDocumentUpload(true));
    expect(result.current.state).toBe("ready");

    await act(async () => {
      await result.current.handleFile(new File(["x"], "test.pdf"));
    });

    expect(result.current.state).toBe("done");
    expect(result.current.document).toEqual(fakeParsed);
    expect(result.current.error).toBeNull();
  });

  it("transitions ready -> parsing -> error on parse failure", async () => {
    mockParseDocument.mockRejectedValue(
      new MockDocumentParseError("Bad file format")
    );

    const { result } = renderHook(() => useDocumentUpload(true));

    await act(async () => {
      await result.current.handleFile(new File(["x"], "test.pdf"));
    });

    expect(result.current.state).toBe("error");
    expect(result.current.error).toBe("Bad file format");
    expect(result.current.document).toBeNull();
  });

  it("transitions disabled -> ready when isVerified becomes true", async () => {
    const { result, rerender } = renderHook(
      ({ isVerified }) => useDocumentUpload(isVerified),
      { initialProps: { isVerified: false } }
    );

    expect(result.current.state).toBe("disabled");

    rerender({ isVerified: true });

    await waitFor(() => {
      expect(result.current.state).toBe("ready");
    });
  });

  it("transitions done -> disabled when isVerified becomes false (clears document)", async () => {
    mockParseDocument.mockResolvedValue(fakeParsed);

    const { result, rerender } = renderHook(
      ({ isVerified }) => useDocumentUpload(isVerified),
      { initialProps: { isVerified: true } }
    );

    // Parse a document first
    await act(async () => {
      await result.current.handleFile(new File(["x"], "test.pdf"));
    });

    expect(result.current.state).toBe("done");
    expect(result.current.document).toEqual(fakeParsed);

    // Lose attestation
    rerender({ isVerified: false });

    await waitFor(() => {
      expect(result.current.state).toBe("disabled");
    });

    expect(result.current.document).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("reset() returns to 'ready' when verified", async () => {
    mockParseDocument.mockResolvedValue(fakeParsed);

    const { result } = renderHook(() => useDocumentUpload(true));

    await act(async () => {
      await result.current.handleFile(new File(["x"], "test.pdf"));
    });

    expect(result.current.state).toBe("done");

    act(() => {
      result.current.reset();
    });

    expect(result.current.state).toBe("ready");
    expect(result.current.document).toBeNull();
    expect(result.current.error).toBeNull();
  });
});
