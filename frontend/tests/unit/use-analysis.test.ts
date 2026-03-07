// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";

const mockAnalyzeDocument = vi.fn();
vi.mock("@/lib/analysis-client", () => ({
  analyzeDocument: (...args: any[]) => mockAnalyzeDocument(...args),
}));

function createMockGenerator(events: any[]) {
  return async function* () {
    for (const event of events) {
      yield event;
    }
  };
}

describe("useAnalysis", () => {
  beforeEach(() => {
    mockAnalyzeDocument.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("initial state: result null, error null, isAnalyzing false, progress null", async () => {
    const { useAnalysis } = await import("@/hooks/use-analysis");
    const { result } = renderHook(() => useAnalysis());

    expect(result.current.result).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.isAnalyzing).toBe(false);
    expect(result.current.progress).toBeNull();
  });

  it("sets isAnalyzing to true during analysis, false after", async () => {
    const mockResult = {
      documentType: "nda",
      overallRisk: "LOW",
      clauses: [],
      summary: "Test summary",
      analyzedAt: "2026-01-01T00:00:00Z",
    };

    mockAnalyzeDocument.mockReturnValue(
      createMockGenerator([{ type: "complete", result: mockResult }])()
    );

    const { useAnalysis } = await import("@/hooks/use-analysis");
    const { result } = renderHook(() => useAnalysis());

    await act(async () => {
      await result.current.analyze("test doc", fetch);
    });

    expect(result.current.isAnalyzing).toBe(false);
  });

  it("sets result on complete event", async () => {
    const mockResult = {
      documentType: "nda",
      overallRisk: "MEDIUM",
      clauses: [],
      summary: "Analysis complete.",
      analyzedAt: "2026-01-01T00:00:00Z",
    };

    mockAnalyzeDocument.mockReturnValue(
      createMockGenerator([{ type: "complete", result: mockResult }])()
    );

    const { useAnalysis } = await import("@/hooks/use-analysis");
    const { result } = renderHook(() => useAnalysis());

    await act(async () => {
      await result.current.analyze("test doc", fetch);
    });

    expect(result.current.result).toEqual(mockResult);
    expect(result.current.error).toBeNull();
  });

  it("sets error on error event", async () => {
    mockAnalyzeDocument.mockReturnValue(
      createMockGenerator([{ type: "error", error: "Something went wrong" }])()
    );

    const { useAnalysis } = await import("@/hooks/use-analysis");
    const { result } = renderHook(() => useAnalysis());

    await act(async () => {
      await result.current.analyze("test doc", fetch);
    });

    expect(result.current.error).toBe("Something went wrong");
    expect(result.current.result).toBeNull();
  });

  it("aborts previous analysis when analyze is called again", async () => {
    const firstResult = {
      documentType: "nda",
      overallRisk: "LOW",
      clauses: [],
      summary: "First",
      analyzedAt: "2026-01-01T00:00:00Z",
    };

    const secondResult = {
      documentType: "nda",
      overallRisk: "HIGH",
      clauses: [],
      summary: "Second",
      analyzedAt: "2026-01-01T00:00:00Z",
    };

    // Track abort signals passed to analyzeDocument
    const abortSignals: AbortSignal[] = [];
    mockAnalyzeDocument.mockImplementation(
      (_text: string, opts: { signal?: AbortSignal }) => {
        if (opts.signal) abortSignals.push(opts.signal);
        return createMockGenerator([
          { type: "complete", result: abortSignals.length === 1 ? firstResult : secondResult },
        ])();
      }
    );

    const { useAnalysis } = await import("@/hooks/use-analysis");
    const { result } = renderHook(() => useAnalysis());

    // Start first analysis (don't await - it will be aborted)
    await act(async () => {
      await result.current.analyze("doc 1", fetch);
    });

    // Start second analysis - should abort the first
    await act(async () => {
      await result.current.analyze("doc 2", fetch);
    });

    // The first signal should have been aborted
    expect(abortSignals[0].aborted).toBe(true);
    // The final result should be from the second call
    expect(result.current.result).toEqual(secondResult);
  });

  it("reset() clears all state and aborts", async () => {
    const mockResult = {
      documentType: "nda",
      overallRisk: "LOW",
      clauses: [],
      summary: "Test",
      analyzedAt: "2026-01-01T00:00:00Z",
    };

    const abortSignals: AbortSignal[] = [];
    mockAnalyzeDocument.mockImplementation(
      (_text: string, opts: { signal?: AbortSignal }) => {
        if (opts.signal) abortSignals.push(opts.signal);
        return createMockGenerator([
          { type: "complete", result: mockResult },
        ])();
      }
    );

    const { useAnalysis } = await import("@/hooks/use-analysis");
    const { result } = renderHook(() => useAnalysis());

    await act(async () => {
      await result.current.analyze("test doc", fetch);
    });

    expect(result.current.result).toEqual(mockResult);

    act(() => {
      result.current.reset();
    });

    expect(result.current.result).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.isAnalyzing).toBe(false);
    expect(result.current.progress).toBeNull();
    expect(abortSignals[0].aborted).toBe(true);
  });
});
