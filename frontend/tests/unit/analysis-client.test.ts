import { describe, expect, it, vi, beforeEach } from "vitest";
import type { ConfidentialChatStreamChunk } from "@/lib/confidential-chat";

const mockStreamConfidentialChat = vi.hoisted(() => vi.fn());

vi.mock("@/lib/confidential-chat", () => ({
  streamConfidentialChat: mockStreamConfidentialChat,
}));

/**
 * Helper: make the mock return an async generator yielding the given chunks.
 */
function mockStream(chunks: ConfidentialChatStreamChunk[]) {
  mockStreamConfidentialChat.mockImplementation(async function* () {
    for (const chunk of chunks) {
      yield chunk;
    }
  });
}

/** A minimal valid AnalysisResult JSON string. */
function validAnalysisJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    documentType: "nda",
    overallRisk: "MEDIUM",
    clauses: [
      {
        id: "clause-1",
        name: "Confidentiality",
        section: "Section 1",
        originalText: "All information is confidential.",
        category: "confidentiality",
        riskLevel: "LOW",
        explanation: "Standard clause.",
        impact: "Minimal risk.",
        benchmark: "Market standard.",
        redline: null,
      },
    ],
    summary: "This NDA is fairly standard with low overall risk.",
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// parseAnalysisResult
// ---------------------------------------------------------------------------
describe("parseAnalysisResult", () => {
  let parseAnalysisResult: typeof import("@/lib/analysis-client").parseAnalysisResult;

  beforeEach(async () => {
    const mod = await import("@/lib/analysis-client");
    parseAnalysisResult = mod.parseAnalysisResult;
  });

  it("parses valid JSON into AnalysisResult", () => {
    const json = validAnalysisJson({ analyzedAt: "2026-01-01T00:00:00Z" });
    const result = parseAnalysisResult(json);

    expect(result.documentType).toBe("nda");
    expect(result.overallRisk).toBe("MEDIUM");
    expect(result.clauses).toHaveLength(1);
    expect(result.clauses[0].id).toBe("clause-1");
    expect(result.summary).toContain("NDA");
    expect(result.analyzedAt).toBe("2026-01-01T00:00:00Z");
  });

  it("strips markdown code fences (```json...```)", () => {
    const json = validAnalysisJson({ analyzedAt: "2026-01-01T00:00:00Z" });
    const wrapped = "```json\n" + json + "\n```";
    const result = parseAnalysisResult(wrapped);

    expect(result.documentType).toBe("nda");
    expect(result.overallRisk).toBe("MEDIUM");
  });

  it("extracts JSON from surrounding text", () => {
    const json = validAnalysisJson({ analyzedAt: "2026-01-01T00:00:00Z" });
    const wrapped = "Here is the analysis:\n" + json + "\n\nLet me know if you need anything else.";
    const result = parseAnalysisResult(wrapped);

    expect(result.documentType).toBe("nda");
  });

  it("adds analyzedAt if missing", () => {
    const json = validAnalysisJson();
    // Ensure no analyzedAt in the source
    const parsed = JSON.parse(json);
    delete parsed.analyzedAt;
    const withoutTimestamp = JSON.stringify(parsed);

    const before = new Date().toISOString();
    const result = parseAnalysisResult(withoutTimestamp);
    const after = new Date().toISOString();

    expect(result.analyzedAt).toBeDefined();
    expect(result.analyzedAt >= before).toBe(true);
    expect(result.analyzedAt <= after).toBe(true);
  });

  it("throws on missing required fields (documentType, overallRisk, clauses, summary)", () => {
    // Missing documentType
    expect(() =>
      parseAnalysisResult(
        JSON.stringify({ overallRisk: "LOW", clauses: [], summary: "ok" })
      )
    ).toThrow("Missing required fields");

    // Missing overallRisk
    expect(() =>
      parseAnalysisResult(
        JSON.stringify({ documentType: "nda", clauses: [], summary: "ok" })
      )
    ).toThrow("Missing required fields");

    // Missing clauses
    expect(() =>
      parseAnalysisResult(
        JSON.stringify({
          documentType: "nda",
          overallRisk: "LOW",
          summary: "ok",
        })
      )
    ).toThrow("Missing required fields");

    // Missing summary
    expect(() =>
      parseAnalysisResult(
        JSON.stringify({
          documentType: "nda",
          overallRisk: "LOW",
          clauses: [],
        })
      )
    ).toThrow("Missing required fields");
  });

  it("throws on invalid JSON", () => {
    expect(() => parseAnalysisResult("not json at all {{{")).toThrow();
  });

  it("falls back to 'other' for unknown documentType", () => {
    const json = JSON.stringify({
      documentType: "unknown_type",
      overallRisk: "LOW",
      clauses: [],
      summary: "Test",
      analyzedAt: "2026-01-01T00:00:00Z",
    });
    const result = parseAnalysisResult(json);
    expect(result.documentType).toBe("other");
  });

  it("throws on invalid overallRisk value", () => {
    const json = JSON.stringify({
      documentType: "nda",
      overallRisk: "EXTREME",
      clauses: [],
      summary: "Test",
      analyzedAt: "2026-01-01T00:00:00Z",
    });
    expect(() => parseAnalysisResult(json)).toThrow(
      'Invalid overallRisk value: "EXTREME"'
    );
  });

  it("falls back to 'MEDIUM' for unknown clause riskLevel", () => {
    const json = JSON.stringify({
      documentType: "nda",
      overallRisk: "LOW",
      clauses: [
        {
          id: "clause-1",
          name: "Test",
          section: "Section 1",
          originalText: "Text",
          category: "other",
          riskLevel: "UNKNOWN",
          explanation: "Explanation",
          impact: "Impact",
          benchmark: "Benchmark",
          redline: null,
        },
      ],
      summary: "Test",
      analyzedAt: "2026-01-01T00:00:00Z",
    });
    const result = parseAnalysisResult(json);
    expect(result.clauses[0].riskLevel).toBe("MEDIUM");
  });

  it("handles empty clauses array (valid but unusual)", () => {
    const json = JSON.stringify({
      documentType: "other",
      overallRisk: "LOW",
      clauses: [],
      summary: "No clauses found.",
      analyzedAt: "2026-01-01T00:00:00Z",
    });
    const result = parseAnalysisResult(json);

    expect(result.clauses).toEqual([]);
    expect(result.documentType).toBe("other");
  });
});

// ---------------------------------------------------------------------------
// analyzeDocument
// ---------------------------------------------------------------------------
describe("analyzeDocument", () => {
  let analyzeDocument: typeof import("@/lib/analysis-client").analyzeDocument;

  beforeEach(async () => {
    mockStreamConfidentialChat.mockReset();
    const mod = await import("@/lib/analysis-client");
    analyzeDocument = mod.analyzeDocument;
  });

  it("yields progress events during streaming", async () => {
    mockStream([
      { type: "delta", content: "{" },
      { type: "delta", content: '"doc' },
      { type: "delta", content: 'umentType"' },
      {
        type: "done",
        content: validAnalysisJson(),
      },
    ]);

    const events: Awaited<ReturnType<typeof import("@/lib/analysis-client").analyzeDocument> extends AsyncGenerator<infer T> ? T : never>[] = [];
    for await (const event of analyzeDocument("test doc", {
      fetchImpl: fetch,
    })) {
      events.push(event);
    }

    const progressEvents = events.filter((e) => e.type === "progress");
    expect(progressEvents).toHaveLength(3);

    // Each progress event should increment tokensReceived
    expect(
      (progressEvents[0] as { type: "progress"; progress: { tokensReceived: number } }).progress
        .tokensReceived
    ).toBe(1);
    expect(
      (progressEvents[1] as { type: "progress"; progress: { tokensReceived: number } }).progress
        .tokensReceived
    ).toBe(2);
    expect(
      (progressEvents[2] as { type: "progress"; progress: { tokensReceived: number } }).progress
        .tokensReceived
    ).toBe(3);

    // All progress events should have isStreaming true
    for (const pe of progressEvents) {
      expect(
        (pe as { type: "progress"; progress: { isStreaming: boolean } }).progress.isStreaming
      ).toBe(true);
    }
  });

  it("yields complete event with parsed result", async () => {
    const json = validAnalysisJson();
    mockStream([
      { type: "delta", content: json.slice(0, 10) },
      { type: "done", content: json },
    ]);

    const events: unknown[] = [];
    for await (const event of analyzeDocument("test doc", {
      fetchImpl: fetch,
    })) {
      events.push(event);
    }

    const completeEvent = events.find(
      (e) => (e as { type: string }).type === "complete"
    ) as { type: "complete"; result: { documentType: string } } | undefined;
    expect(completeEvent).toBeDefined();
    expect(completeEvent!.result.documentType).toBe("nda");
  });

  it("yields error event on stream error", async () => {
    mockStream([
      { type: "delta", content: "partial" },
      { type: "error", error: "Connection lost" },
    ]);

    const events: unknown[] = [];
    for await (const event of analyzeDocument("test doc", {
      fetchImpl: fetch,
    })) {
      events.push(event);
    }

    const errorEvent = events.find(
      (e) => (e as { type: string }).type === "error"
    ) as { type: "error"; error: string } | undefined;
    expect(errorEvent).toBeDefined();
    expect(errorEvent!.error).toBe("Connection lost");
  });

  it("yields error event on malformed JSON from model", async () => {
    mockStream([
      { type: "delta", content: "not valid json" },
      { type: "done", content: "not valid json at all" },
    ]);

    const events: unknown[] = [];
    for await (const event of analyzeDocument("test doc", {
      fetchImpl: fetch,
    })) {
      events.push(event);
    }

    const errorEvent = events.find(
      (e) => (e as { type: string }).type === "error"
    ) as { type: "error"; error: string } | undefined;
    expect(errorEvent).toBeDefined();
    expect(errorEvent!.error).toContain("Failed to parse analysis result");
  });

  it("passes system and user messages to streamConfidentialChat", async () => {
    mockStream([{ type: "done", content: validAnalysisJson() }]);

    // Consume the generator
    for await (const _ of analyzeDocument("My contract text", {
      fetchImpl: fetch,
      documentTypeOverride: "nda",
    })) {
      // no-op
    }

    expect(mockStreamConfidentialChat).toHaveBeenCalledOnce();
    const [payload, opts] = mockStreamConfidentialChat.mock.calls[0];

    // System message
    expect(payload.messages[0].role).toBe("system");
    expect(payload.messages[0].content).toContain("ClearContract");

    // User message with document text
    expect(payload.messages[1].role).toBe("user");
    expect(payload.messages[1].content).toContain("My contract text");
    expect(payload.messages[1].content).toContain("nda");

    // Low temperature for analysis
    expect(payload.temperature).toBe(0.1);
    expect(payload.max_tokens).toBe(8192);
    expect(payload.stream).toBe(true);

    // fetchImpl passed through
    expect(opts.fetchImpl).toBe(fetch);
  });

  it("passes signal through to streamConfidentialChat", async () => {
    mockStream([{ type: "done", content: validAnalysisJson() }]);

    const controller = new AbortController();
    for await (const _ of analyzeDocument("test", {
      fetchImpl: fetch,
      signal: controller.signal,
    })) {
      // no-op
    }

    const [, opts] = mockStreamConfidentialChat.mock.calls[0];
    expect(opts.signal).toBe(controller.signal);
  });

  it("ignores reasoning_delta chunks", async () => {
    mockStream([
      { type: "reasoning_delta", reasoning_content: "thinking..." },
      { type: "delta", content: validAnalysisJson().slice(0, 5) },
      { type: "done", content: validAnalysisJson() },
    ]);

    const events: unknown[] = [];
    for await (const event of analyzeDocument("test doc", {
      fetchImpl: fetch,
    })) {
      events.push(event);
    }

    // Should have progress + complete but no reasoning events
    const types = events.map((e) => (e as { type: string }).type);
    expect(types).not.toContain("reasoning_delta");
    expect(types).toContain("progress");
    expect(types).toContain("complete");
  });
});
