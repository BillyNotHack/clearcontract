// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { SummaryTab } from "@/components/summary-tab";
import type { AnalysisResult } from "@/lib/types/analysis";

// Mock react-markdown so we don't need the full MDX pipeline in tests
vi.mock("react-markdown", () => ({
  __esModule: true,
  default: ({ children }: { children: string }) => {
    const paragraphs = children.split(/\n\n+/).filter(Boolean);
    return (
      <>
        {paragraphs.map((p: string, i: number) => (
          <p key={i}>{p}</p>
        ))}
      </>
    );
  },
}));

const mockResult: AnalysisResult = {
  documentType: "vendor_agreement",
  overallRisk: "HIGH",
  clauses: [
    {
      id: "clause-1",
      name: "Indemnification",
      section: "Section 5",
      originalText: "Original text here.",
      category: "indemnification",
      riskLevel: "HIGH",
      explanation: "One-sided indemnification.",
      impact: "Significant financial exposure.",
      benchmark: "Mutual indemnification is standard.",
      redline: null,
    },
  ],
  summary:
    "This vendor agreement contains several concerning provisions.\n\nThe indemnification clause is one-sided and exposes the client to significant risk.\n\nWe recommend negotiating mutual indemnification terms.",
  analyzedAt: "2026-03-07T14:30:00Z",
};

describe("SummaryTab", () => {
  afterEach(() => {
    cleanup();
  });

  // 1. Renders overall risk badge
  it("renders overall risk badge", () => {
    render(<SummaryTab result={mockResult} />);
    expect(screen.getByText("HIGH")).toBeTruthy();
  });

  // 2. Renders document type
  it("renders document type", () => {
    render(<SummaryTab result={mockResult} />);
    // "vendor_agreement" should be displayed as "vendor agreement" in the metadata span
    const metadataSpan = screen.getByText(/vendor agreement · Analyzed/);
    expect(metadataSpan).toBeTruthy();
  });

  // 3. Renders summary paragraphs
  it("renders summary paragraphs", () => {
    render(<SummaryTab result={mockResult} />);
    expect(
      screen.getByText("This vendor agreement contains several concerning provisions.")
    ).toBeTruthy();
    expect(
      screen.getByText(
        "The indemnification clause is one-sided and exposes the client to significant risk."
      )
    ).toBeTruthy();
    expect(
      screen.getByText("We recommend negotiating mutual indemnification terms.")
    ).toBeTruthy();
  });

  // 4. Copy button changes text to "Copied!" on click
  it("copy button changes text to 'Copied!' on click", async () => {
    // Mock navigator.clipboard
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: { writeText: writeTextMock },
    });

    render(<SummaryTab result={mockResult} />);

    const copyButton = screen.getByRole("button", { name: /copy executive summary/i });
    expect(copyButton.textContent).toBe("Copy Summary");

    fireEvent.click(copyButton);

    // Wait for async clipboard call
    await vi.waitFor(() => {
      expect(copyButton.textContent).toBe("Copied!");
    });

    expect(writeTextMock).toHaveBeenCalledWith(mockResult.summary);
  });

  // 5. Renders "Executive Summary" heading
  it("renders 'Executive Summary' heading", () => {
    render(<SummaryTab result={mockResult} />);
    const heading = screen.getByText("Executive Summary");
    expect(heading).toBeTruthy();
    expect(heading.tagName).toBe("H3");
  });
});
