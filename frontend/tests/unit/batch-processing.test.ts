// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";

// ── Mocks ──────────────────────────────────────────────────────────────────
const { mockParseDocument } = vi.hoisted(() => ({
  mockParseDocument: vi.fn(),
}));

vi.mock("@/lib/document-parser", () => ({
  parseDocument: mockParseDocument,
}));

vi.mock("@/lib/analysis-client", () => ({
  analyzeDocument: vi.fn(),
}));

import { useBatchProcessing } from "@/hooks/use-batch-processing";

// ── Helpers ────────────────────────────────────────────────────────────────
function makeFile(name: string): File {
  return new File(["test-content"], name, { type: "application/pdf" });
}

// ── Tests ──────────────────────────────────────────────────────────────────
describe("useBatchProcessing", () => {
  beforeEach(() => {
    mockParseDocument.mockReset();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("initial state: empty items, not processing, currentIndex -1", () => {
    const { result } = renderHook(() => useBatchProcessing());
    expect(result.current.state.items).toEqual([]);
    expect(result.current.state.isProcessing).toBe(false);
    expect(result.current.state.currentIndex).toBe(-1);
  });

  it("addFiles adds items with 'queued' status", () => {
    const { result } = renderHook(() => useBatchProcessing());
    const files = [makeFile("contract-a.pdf"), makeFile("contract-b.pdf")];

    act(() => {
      result.current.addFiles(files);
    });

    expect(result.current.state.items).toHaveLength(2);
    expect(result.current.state.items[0].status).toBe("queued");
    expect(result.current.state.items[1].status).toBe("queued");
    expect(result.current.state.items[0].file).toBe(files[0]);
    expect(result.current.state.items[1].file).toBe(files[1]);
  });

  it("items get unique IDs", () => {
    const { result } = renderHook(() => useBatchProcessing());

    act(() => {
      result.current.addFiles([makeFile("a.pdf"), makeFile("b.pdf")]);
    });

    const ids = result.current.state.items.map((i) => i.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("addFiles appends to existing items", () => {
    const { result } = renderHook(() => useBatchProcessing());

    act(() => {
      result.current.addFiles([makeFile("first.pdf")]);
    });
    act(() => {
      result.current.addFiles([makeFile("second.pdf")]);
    });

    expect(result.current.state.items).toHaveLength(2);
  });

  it("removeItem removes an item by id", () => {
    const { result } = renderHook(() => useBatchProcessing());

    act(() => {
      result.current.addFiles([makeFile("a.pdf"), makeFile("b.pdf")]);
    });

    const idToRemove = result.current.state.items[0].id;

    act(() => {
      result.current.removeItem(idToRemove);
    });

    expect(result.current.state.items).toHaveLength(1);
    expect(result.current.state.items[0].id).not.toBe(idToRemove);
  });

  it("clearAll clears everything and removes localStorage", () => {
    const { result } = renderHook(() => useBatchProcessing());

    act(() => {
      result.current.addFiles([makeFile("a.pdf")]);
    });

    // Simulate something in localStorage
    localStorage.setItem("clearcontract-batch-progress", '{"items":[]}');

    act(() => {
      result.current.clearAll();
    });

    expect(result.current.state.items).toEqual([]);
    expect(result.current.state.isProcessing).toBe(false);
    expect(result.current.state.currentIndex).toBe(-1);
    expect(localStorage.getItem("clearcontract-batch-progress")).toBeNull();
  });

  it("getItem returns the correct item by id", () => {
    const { result } = renderHook(() => useBatchProcessing());

    act(() => {
      result.current.addFiles([makeFile("a.pdf"), makeFile("b.pdf")]);
    });

    const targetId = result.current.state.items[1].id;
    const found = result.current.getItem(targetId);

    expect(found).toBeDefined();
    expect(found!.id).toBe(targetId);
  });

  it("getItem returns undefined for unknown id", () => {
    const { result } = renderHook(() => useBatchProcessing());
    expect(result.current.getItem("nonexistent")).toBeUndefined();
  });

  it("new items have null parsedDocument, analysis, riskCounts, error, timestamps", () => {
    const { result } = renderHook(() => useBatchProcessing());

    act(() => {
      result.current.addFiles([makeFile("a.pdf")]);
    });

    const item = result.current.state.items[0];
    expect(item.parsedDocument).toBeNull();
    expect(item.analysis).toBeNull();
    expect(item.riskCounts).toBeNull();
    expect(item.error).toBeNull();
    expect(item.startedAt).toBeNull();
    expect(item.completedAt).toBeNull();
  });

  it("stopProcessing sets isProcessing to false and currentIndex to -1", () => {
    const { result } = renderHook(() => useBatchProcessing());

    // Manually trigger stopProcessing (even without starting)
    act(() => {
      result.current.stopProcessing();
    });

    expect(result.current.state.isProcessing).toBe(false);
    expect(result.current.state.currentIndex).toBe(-1);
  });

  it("restores completed items from localStorage on mount", () => {
    const saved = {
      items: [
        {
          id: "restored-1",
          file: null,
          status: "complete",
          parsedDocument: null,
          analysis: {
            documentType: "nda",
            overallRisk: "LOW",
            clauses: [],
            summary: "Test",
            analyzedAt: "2026-01-01T00:00:00Z",
          },
          riskCounts: { critical: 0, high: 0, medium: 0, low: 0, total: 0 },
          error: null,
          startedAt: "2026-01-01T00:00:00Z",
          completedAt: "2026-01-01T00:00:01Z",
        },
        {
          id: "restored-2",
          file: null,
          status: "processing",
          parsedDocument: null,
          analysis: null,
          riskCounts: null,
          error: null,
          startedAt: "2026-01-01T00:00:00Z",
          completedAt: null,
        },
      ],
    };
    localStorage.setItem("clearcontract-batch-progress", JSON.stringify(saved));

    const { result } = renderHook(() => useBatchProcessing());

    // Completed items stay complete
    expect(result.current.state.items[0].status).toBe("complete");
    expect(result.current.state.items[0].analysis).toBeDefined();

    // Non-complete items reset to queued
    expect(result.current.state.items[1].status).toBe("queued");
  });
});
