import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AnalysisResult } from "@/lib/types/analysis";
import { getPdfReportFilename } from "@/lib/export/pdf-report";

// Mock jsPDF and jspdf-autotable to avoid actual PDF generation in tests
const mockText = vi.fn();
const mockSetFontSize = vi.fn();
const mockSetFont = vi.fn();
const mockSetTextColor = vi.fn();
const mockAddPage = vi.fn();
const mockSetPage = vi.fn();
const mockGetNumberOfPages = vi.fn().mockReturnValue(1);
const mockSplitTextToSize = vi.fn().mockReturnValue(["Summary line"]);
const mockOutput = vi.fn().mockReturnValue(new Blob(["fake-pdf-content"], { type: "application/pdf" }));

vi.mock("jspdf", () => {
  class MockJsPDF {
    text = mockText;
    setFontSize = mockSetFontSize;
    setFont = mockSetFont;
    setTextColor = mockSetTextColor;
    addPage = mockAddPage;
    setPage = mockSetPage;
    getNumberOfPages = mockGetNumberOfPages;
    splitTextToSize = mockSplitTextToSize;
    output = mockOutput;
    internal = {
      pageSize: {
        getWidth: () => 210,
        getHeight: () => 297,
      },
    };
    lastAutoTable = { finalY: 120 };
  }
  return { jsPDF: MockJsPDF };
});

vi.mock("jspdf-autotable", () => ({
  default: vi.fn(),
}));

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
      explanation: "Overly broad definition that could encompass publicly available information and prior knowledge of the receiving party.",
      impact: "Covers publicly available info",
      benchmark: "Non-public information with standard exclusions",
      redline: {
        suggestedText: "Non-public information disclosed by Disclosing Party that is marked as confidential",
        rationale: "Narrows scope to standard market terms",
        negotiationNote: "Standard request, likely accepted",
      },
    },
    {
      id: "clause-2",
      name: "Non-Compete",
      section: "Section 5",
      originalText: "Receiving Party shall not compete for 5 years",
      category: "non_compete",
      riskLevel: "HIGH",
      explanation: "Duration exceeds market standard of 1-2 years.",
      impact: "Restricts business activity",
      benchmark: "1-2 year non-compete with geographic limits",
      redline: {
        suggestedText: "Receiving Party shall not compete for 1 year within the territory",
        rationale: "Aligns with market norms",
        negotiationNote: "May require negotiation",
      },
    },
    {
      id: "clause-3",
      name: "Governing Law",
      section: "Section 12",
      originalText: "This agreement shall be governed by the laws of New York.",
      category: "governing_law",
      riskLevel: "LOW",
      explanation: "Standard governing law clause.",
      impact: "No significant risk",
      benchmark: "Standard clause",
      redline: null,
    },
  ],
  summary: "This NDA contains several high-risk provisions that require attention. The confidentiality definition is overly broad and the non-compete duration exceeds market standards.",
  analyzedAt: "2025-01-15T10:30:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  mockGetNumberOfPages.mockReturnValue(1);
  mockOutput.mockReturnValue(new Blob(["fake-pdf-content"], { type: "application/pdf" }));
});

describe("generatePdfReport", () => {
  it("returns a Blob", async () => {
    const { generatePdfReport } = await import("@/lib/export/pdf-report");
    const blob = await generatePdfReport(mockResult, "test-contract.pdf");
    expect(blob).toBeInstanceOf(Blob);
  });

  it("returns a Blob with application/pdf type", async () => {
    const { generatePdfReport } = await import("@/lib/export/pdf-report");
    const blob = await generatePdfReport(mockResult, "test-contract.pdf");
    expect(blob.type).toBe("application/pdf");
  });

  it("generated blob has non-zero size", async () => {
    const { generatePdfReport } = await import("@/lib/export/pdf-report");
    const blob = await generatePdfReport(mockResult, "test-contract.pdf");
    expect(blob.size).toBeGreaterThan(0);
  });

  it("calls jsPDF output with blob format", async () => {
    const { generatePdfReport } = await import("@/lib/export/pdf-report");
    await generatePdfReport(mockResult, "test-contract.pdf");
    expect(mockOutput).toHaveBeenCalledWith("blob");
  });

  it("renders the document name in the PDF", async () => {
    const { generatePdfReport } = await import("@/lib/export/pdf-report");
    await generatePdfReport(mockResult, "my-nda.docx");
    expect(mockText).toHaveBeenCalledWith(
      expect.stringContaining("my-nda.docx"),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("renders the overall risk level", async () => {
    const { generatePdfReport } = await import("@/lib/export/pdf-report");
    await generatePdfReport(mockResult, "test.pdf");
    expect(mockText).toHaveBeenCalledWith(
      expect.stringContaining("Overall Risk: HIGH"),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("sets risk color for the overall risk text", async () => {
    const { generatePdfReport } = await import("@/lib/export/pdf-report");
    await generatePdfReport(mockResult, "test.pdf");
    // HIGH risk color is [234, 88, 12]
    expect(mockSetTextColor).toHaveBeenCalledWith(234, 88, 12);
  });

  it("adds footer to every page", async () => {
    mockGetNumberOfPages.mockReturnValue(2);
    const { generatePdfReport } = await import("@/lib/export/pdf-report");
    await generatePdfReport(mockResult, "test.pdf");
    expect(mockSetPage).toHaveBeenCalledWith(1);
    expect(mockSetPage).toHaveBeenCalledWith(2);
  });

  it("accepts optional decisions parameter", async () => {
    const { generatePdfReport } = await import("@/lib/export/pdf-report");
    const decisions = {
      "clause-1": { clauseId: "clause-1", decision: "accept" as const },
    };
    const blob = await generatePdfReport(mockResult, "test.pdf", decisions);
    expect(blob).toBeInstanceOf(Blob);
  });
});

describe("getPdfReportFilename", () => {
  it("strips extension and appends _risk_report.pdf", () => {
    expect(getPdfReportFilename("contract.docx")).toBe("contract_risk_report.pdf");
  });

  it("handles .pdf extension", () => {
    expect(getPdfReportFilename("agreement.pdf")).toBe("agreement_risk_report.pdf");
  });

  it("handles names without extension", () => {
    expect(getPdfReportFilename("my-contract")).toBe("my-contract_risk_report.pdf");
  });

  it("handles names with multiple dots", () => {
    expect(getPdfReportFilename("my.contract.v2.docx")).toBe("my.contract.v2_risk_report.pdf");
  });

  it("handles names with spaces", () => {
    expect(getPdfReportFilename("My Contract.pdf")).toBe("My Contract_risk_report.pdf");
  });
});
