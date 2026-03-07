import { describe, it, expect, vi, beforeEach } from "vitest";
import type { BatchItem } from "@/lib/types/batch";
import type { AnalysisResult } from "@/lib/types/analysis";
import {
  generateBatchCsv,
  getBatchCsvFilename,
  getBatchZipFilename,
} from "@/lib/export/batch-export";

function makeFile(name: string): File {
  return new File(["test-content"], name, { type: "application/pdf" });
}

function makeAnalysis(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    documentType: "nda",
    overallRisk: "HIGH",
    clauses: [
      {
        id: "clause-1",
        name: "Confidentiality",
        section: "Section 1",
        originalText: "All information is confidential.",
        category: "confidentiality",
        riskLevel: "CRITICAL",
        explanation: "Overly broad.",
        impact: "Covers too much.",
        benchmark: "Standard NDA language.",
        redline: null,
      },
      {
        id: "clause-2",
        name: "Non-Compete",
        section: "Section 2",
        originalText: "No competing for 5 years.",
        category: "non_compete",
        riskLevel: "HIGH",
        explanation: "Too long.",
        impact: "Restricts employment.",
        benchmark: "1-2 years typical.",
        redline: null,
      },
      {
        id: "clause-3",
        name: "Governing Law",
        section: "Section 3",
        originalText: "Governed by NY law.",
        category: "governing_law",
        riskLevel: "LOW",
        explanation: "Standard.",
        impact: "None.",
        benchmark: "Standard.",
        redline: null,
      },
    ],
    summary: "Test summary.",
    analyzedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeItem(overrides: Partial<BatchItem> = {}): BatchItem {
  return {
    id: "item-1",
    file: makeFile("contract-a.pdf"),
    status: "complete",
    parsedDocument: null,
    analysis: makeAnalysis(),
    riskCounts: { critical: 1, high: 1, medium: 0, low: 1, total: 3 },
    error: null,
    startedAt: "2026-01-01T00:00:00Z",
    completedAt: "2026-01-01T00:00:01Z",
    ...overrides,
  };
}

describe("generateBatchCsv", () => {
  it("generates CSV with correct header", () => {
    const csv = generateBatchCsv([makeItem()]);
    const lines = csv.split("\n");
    expect(lines[0]).toBe(
      "Document Name,Type,Overall Risk,Critical,High,Medium,Low,Total Clauses",
    );
  });

  it("includes completed items only", () => {
    const items = [
      makeItem({ id: "complete-1", file: makeFile("done.pdf"), status: "complete" }),
      makeItem({ id: "queued-1", file: makeFile("queued.pdf"), status: "queued" }),
      makeItem({ id: "error-1", file: makeFile("error.pdf"), status: "error" }),
    ];

    const csv = generateBatchCsv(items);
    const lines = csv.split("\n");
    // Header + 1 completed item
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("done.pdf");
  });

  it("escapes double quotes in filenames", () => {
    const items = [
      makeItem({ file: makeFile('contract "special".pdf') }),
    ];

    const csv = generateBatchCsv(items);
    const lines = csv.split("\n");
    // Double quotes are escaped by doubling them inside the quoted field
    expect(lines[1]).toContain('contract ""special"".pdf');
  });

  it("returns only header for empty batch", () => {
    const csv = generateBatchCsv([]);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toBe(
      "Document Name,Type,Overall Risk,Critical,High,Medium,Low,Total Clauses",
    );
  });

  it("includes correct risk counts in CSV row", () => {
    const csv = generateBatchCsv([makeItem()]);
    const lines = csv.split("\n");
    const dataRow = lines[1];
    // The analysis has 1 CRITICAL, 1 HIGH, 0 MEDIUM, 1 LOW = 3 total
    expect(dataRow).toContain("nda,HIGH,1,1,0,1,3");
  });

  it("includes all completed items", () => {
    const items = [
      makeItem({ id: "item-1", file: makeFile("first.pdf") }),
      makeItem({
        id: "item-2",
        file: makeFile("second.pdf"),
        analysis: makeAnalysis({ overallRisk: "LOW", documentType: "vendor_agreement" }),
      }),
    ];

    const csv = generateBatchCsv(items);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(3); // header + 2 data rows
    expect(lines[1]).toContain("first.pdf");
    expect(lines[2]).toContain("second.pdf");
  });
});

describe("getBatchCsvFilename", () => {
  it("includes date in filename", () => {
    const filename = getBatchCsvFilename();
    // Should match pattern: clearcontract-batch-summary-YYYY-MM-DD.csv
    expect(filename).toMatch(
      /^clearcontract-batch-summary-\d{4}-\d{2}-\d{2}\.csv$/,
    );
  });

  it("starts with clearcontract-batch-summary", () => {
    const filename = getBatchCsvFilename();
    expect(filename.startsWith("clearcontract-batch-summary-")).toBe(true);
  });
});

describe("getBatchZipFilename", () => {
  it("includes date in filename", () => {
    const filename = getBatchZipFilename();
    // Should match pattern: clearcontract-batch-results-YYYY-MM-DD.zip
    expect(filename).toMatch(
      /^clearcontract-batch-results-\d{4}-\d{2}-\d{2}\.zip$/,
    );
  });

  it("starts with clearcontract-batch-results", () => {
    const filename = getBatchZipFilename();
    expect(filename.startsWith("clearcontract-batch-results-")).toBe(true);
  });
});
