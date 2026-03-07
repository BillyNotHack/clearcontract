import { describe, it, expect } from "vitest";
import type { AnalysisResult, RedlineDecision } from "@/lib/types/analysis";
import {
  generateRedlinedDocx,
  getRedlinedDocxFilename,
} from "@/lib/export/docx-redlined";
import {
  generateCleanDocx,
  getCleanDocxFilename,
} from "@/lib/export/docx-clean";

const mockResult: AnalysisResult = {
  documentType: "nda",
  overallRisk: "HIGH",
  clauses: [
    {
      id: "clause-1",
      name: "Confidential Information Definition",
      section: "Section 1(a)",
      originalText: "ALL information disclosed by Disclosing Party",
      category: "confidentiality",
      riskLevel: "CRITICAL",
      explanation:
        "Overly broad definition that could encompass publicly available information.",
      impact: "Covers publicly available info",
      benchmark: "Non-public information with standard exclusions",
      redline: {
        suggestedText:
          "Non-public information disclosed by Disclosing Party that is marked as confidential",
        rationale: "Narrows scope to standard market terms",
        negotiationNote: "Standard request, likely accepted",
      },
    },
    {
      id: "clause-2",
      name: "Governing Law",
      section: "Section 12",
      originalText:
        "This agreement shall be governed by the laws of New York.",
      category: "governing_law",
      riskLevel: "LOW",
      explanation: "Standard governing law clause.",
      impact: "No significant risk",
      benchmark: "Standard clause",
      redline: null,
    },
  ],
  summary: "This NDA contains a high-risk provision.",
  analyzedAt: "2025-01-15T10:30:00.000Z",
};

const originalText = [
  "ALL information disclosed by Disclosing Party shall be considered confidential.",
  "This agreement shall be governed by the laws of New York.",
].join("\n\n");

const decisions: Record<string, RedlineDecision> = {
  "clause-1": { clauseId: "clause-1", decision: "accept" },
};

describe("generateRedlinedDocx", () => {
  it("returns a Blob", async () => {
    const blob = await generateRedlinedDocx(
      mockResult,
      "test-contract.docx",
      decisions,
      originalText,
    );
    expect(blob).toBeInstanceOf(Blob);
  });

  it("generated blob has non-zero size", async () => {
    const blob = await generateRedlinedDocx(
      mockResult,
      "test-contract.docx",
      decisions,
      originalText,
    );
    expect(blob.size).toBeGreaterThan(0);
  });
});

describe("getRedlinedDocxFilename", () => {
  it("strips extension and adds _redlined.docx", () => {
    expect(getRedlinedDocxFilename("contract.pdf")).toBe(
      "contract_redlined.docx",
    );
  });

  it("handles .docx extension", () => {
    expect(getRedlinedDocxFilename("agreement.docx")).toBe(
      "agreement_redlined.docx",
    );
  });

  it("handles names without extension", () => {
    expect(getRedlinedDocxFilename("my-contract")).toBe(
      "my-contract_redlined.docx",
    );
  });

  it("handles names with multiple dots", () => {
    expect(getRedlinedDocxFilename("my.contract.v2.docx")).toBe(
      "my.contract.v2_redlined.docx",
    );
  });
});

describe("generateCleanDocx", () => {
  it("returns a Blob", async () => {
    const blob = await generateCleanDocx(
      mockResult,
      "test-contract.docx",
      decisions,
      originalText,
    );
    expect(blob).toBeInstanceOf(Blob);
  });

  it("generated blob has non-zero size", async () => {
    const blob = await generateCleanDocx(
      mockResult,
      "test-contract.docx",
      decisions,
      originalText,
    );
    expect(blob.size).toBeGreaterThan(0);
  });
});

describe("getCleanDocxFilename", () => {
  it("strips extension and adds _clean.docx", () => {
    expect(getCleanDocxFilename("contract.pdf")).toBe("contract_clean.docx");
  });

  it("handles .docx extension", () => {
    expect(getCleanDocxFilename("agreement.docx")).toBe(
      "agreement_clean.docx",
    );
  });

  it("handles names without extension", () => {
    expect(getCleanDocxFilename("my-contract")).toBe("my-contract_clean.docx");
  });

  it("handles names with multiple dots", () => {
    expect(getCleanDocxFilename("my.contract.v2.docx")).toBe(
      "my.contract.v2_clean.docx",
    );
  });
});
