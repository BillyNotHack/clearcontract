// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { ReviewLayout } from "@/components/review-layout";
import type { AnalysisResult } from "@/lib/types/analysis";
import type { ParsedDocument } from "@/lib/types/document";
import type { AttestationInfo } from "@/lib/types/attestation";

// Mock child components to isolate ReviewLayout tests
vi.mock("@/components/risk-report-tab", () => ({
  RiskReportTab: ({ result }: { result: AnalysisResult }) => (
    <div data-testid="risk-report-tab">Risk Report: {result.overallRisk}</div>
  ),
}));

vi.mock("@/components/redlines-tab", () => ({
  RedlinesTab: () => <div data-testid="redlines-tab">Redlines Content</div>,
}));

vi.mock("@/components/summary-tab", () => ({
  SummaryTab: ({ result }: { result: AnalysisResult }) => (
    <div data-testid="summary-tab">Summary: {result.summary}</div>
  ),
}));

vi.mock("@/components/attestation-indicator", () => ({
  AttestationIndicator: ({ attestation }: { attestation: AttestationInfo }) => (
    <div data-testid="attestation-indicator">Attestation: {attestation.status}</div>
  ),
}));

vi.mock("@/components/document-viewer", () => ({
  DocumentViewer: ({ fileName }: { fileName: string }) => (
    <div data-testid="document-viewer">Viewing: {fileName}</div>
  ),
}));

const mockDocument: ParsedDocument = {
  fileName: "test-contract.pdf",
  mimeType: "application/pdf",
  text: "This is paragraph one.\n\nThis is paragraph two.",
  fileBytes: new ArrayBuffer(100),
  fileSize: 1024,
  pageCount: 3,
};

const mockResult: AnalysisResult = {
  documentType: "nda",
  overallRisk: "HIGH",
  clauses: [
    {
      id: "clause-1",
      name: "Confidentiality",
      section: "Section 1",
      originalText: "The parties shall maintain confidentiality.",
      category: "confidentiality",
      riskLevel: "HIGH",
      explanation: "Broad confidentiality clause.",
      impact: "May limit business operations.",
      benchmark: "Standard NDA language.",
      redline: {
        suggestedText: "The parties shall maintain reasonable confidentiality.",
        rationale: "Adding reasonableness standard.",
        negotiationNote: "Likely accepted.",
      },
    },
    {
      id: "clause-2",
      name: "Term",
      section: "Section 2",
      originalText: "This agreement shall last forever.",
      category: "term",
      riskLevel: "CRITICAL",
      explanation: "Perpetual term is unusual.",
      impact: "Indefinite obligation.",
      benchmark: "Typically 2-5 years.",
      redline: {
        suggestedText: "This agreement shall last for 3 years.",
        rationale: "Standard market term.",
        negotiationNote: "Common ask.",
      },
    },
  ],
  summary: "This NDA has significant risk areas.",
  analyzedAt: "2025-06-01T12:00:00.000Z",
};

const mockAttestation: AttestationInfo = {
  status: "verified",
  teeType: "Intel TDX",
  tcbStatus: "UpToDate",
  modelHashPrefix: "a1b2c3d4",
  verifiedAt: "2025-06-01T12:00:00.000Z",
  policyName: "clearcontract-v1.0",
  error: null,
};

function renderLayout(overrides: Partial<React.ComponentProps<typeof ReviewLayout>> = {}) {
  const defaultProps: React.ComponentProps<typeof ReviewLayout> = {
    document: mockDocument,
    result: mockResult,
    attestation: mockAttestation,
    onRetryAttestation: vi.fn(),
    decisions: {},
    onAccept: vi.fn(),
    onReject: vi.fn(),
    onModify: vi.fn(),
    onReset: vi.fn(),
    onAcceptAll: vi.fn(),
    onRejectAll: vi.fn(),
    onBack: vi.fn(),
  };
  return render(<ReviewLayout {...defaultProps} {...overrides} />);
}

describe("ReviewLayout", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders document filename in header", () => {
    renderLayout();
    expect(screen.getByText("test-contract.pdf")).toBeTruthy();
  });

  it("renders all three tab buttons", () => {
    renderLayout();
    expect(screen.getByText("Risk Report")).toBeTruthy();
    expect(screen.getByText("Redlines")).toBeTruthy();
    expect(screen.getByText("Summary")).toBeTruthy();
  });

  it("shows Risk Report tab as active by default", () => {
    renderLayout();
    expect(screen.getByTestId("risk-report-tab")).toBeTruthy();
    const riskTab = screen.getByRole("tab", { name: "Risk Report" });
    expect(riskTab.getAttribute("aria-selected")).toBe("true");
  });

  it("switches to Redlines panel when Redlines tab is clicked", () => {
    renderLayout();
    // Initially, redlines tab content should not be visible
    expect(screen.queryByTestId("redlines-tab")).toBeNull();

    // Click on Redlines tab
    fireEvent.click(screen.getByText("Redlines"));

    // Redlines content should now be visible
    expect(screen.getByTestId("redlines-tab")).toBeTruthy();
    // Risk report should be hidden
    expect(screen.queryByTestId("risk-report-tab")).toBeNull();
  });

  it("switches to Summary panel when Summary tab is clicked", () => {
    renderLayout();
    fireEvent.click(screen.getByText("Summary"));
    expect(screen.getByTestId("summary-tab")).toBeTruthy();
    expect(screen.queryByTestId("risk-report-tab")).toBeNull();
  });

  it("renders the attorney disclaimer in the footer", () => {
    renderLayout();
    expect(
      screen.getByText("ClearContract surfaces risks. The attorney makes every decision.")
    ).toBeTruthy();
  });

  it("calls onBack when back button is clicked", () => {
    const onBack = vi.fn();
    renderLayout({ onBack });
    fireEvent.click(screen.getByLabelText("Go back"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("tab buttons have role='tab' and aria-selected attributes", () => {
    renderLayout();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(3);

    // Risk Report tab should be selected
    const riskTab = tabs.find((t) => t.textContent === "Risk Report");
    expect(riskTab?.getAttribute("aria-selected")).toBe("true");

    // Other tabs should not be selected
    const redlinesTab = tabs.find((t) => t.textContent === "Redlines");
    expect(redlinesTab?.getAttribute("aria-selected")).toBe("false");

    const summaryTab = tabs.find((t) => t.textContent === "Summary");
    expect(summaryTab?.getAttribute("aria-selected")).toBe("false");
  });

  it("tab panels have role='tabpanel' attribute", () => {
    renderLayout();
    const panels = screen.getAllByRole("tabpanel");
    // Only the visible panel should be queryable as role="tabpanel"
    // Hidden panels with hidden attribute are excluded from accessibility tree
    expect(panels.length).toBeGreaterThanOrEqual(1);

    // The visible panel should have the correct id
    const visiblePanel = panels.find((p) => !p.hidden);
    expect(visiblePanel?.id).toBe("panel-risk");
  });

  it("renders the attestation indicator", () => {
    renderLayout();
    expect(screen.getByTestId("attestation-indicator")).toBeTruthy();
  });

  it("renders the document viewer", () => {
    renderLayout();
    expect(screen.getByTestId("document-viewer")).toBeTruthy();
  });

  it("navigates tabs with arrow keys", () => {
    renderLayout();
    const riskTab = screen.getByRole("tab", { name: "Risk Report" });

    // Focus on the Risk Report tab and press ArrowRight
    riskTab.focus();
    fireEvent.keyDown(riskTab, { key: "ArrowRight" });

    // Should switch to Redlines
    expect(screen.getByTestId("redlines-tab")).toBeTruthy();
    const redlinesTab = screen.getByRole("tab", { name: "Redlines" });
    expect(redlinesTab.getAttribute("aria-selected")).toBe("true");

    // Press ArrowRight again to go to Summary
    fireEvent.keyDown(redlinesTab, { key: "ArrowRight" });
    expect(screen.getByTestId("summary-tab")).toBeTruthy();

    // Press ArrowRight again to wrap to Risk Report
    const summaryTab = screen.getByRole("tab", { name: "Summary" });
    fireEvent.keyDown(summaryTab, { key: "ArrowRight" });
    expect(screen.getByTestId("risk-report-tab")).toBeTruthy();
  });

  it("navigates tabs backwards with ArrowLeft", () => {
    renderLayout();
    const riskTab = screen.getByRole("tab", { name: "Risk Report" });

    // ArrowLeft from first tab should wrap to last (Summary)
    riskTab.focus();
    fireEvent.keyDown(riskTab, { key: "ArrowLeft" });

    expect(screen.getByTestId("summary-tab")).toBeTruthy();
    const summaryTab = screen.getByRole("tab", { name: "Summary" });
    expect(summaryTab.getAttribute("aria-selected")).toBe("true");
  });

  it("tab aria-controls matches panel id", () => {
    renderLayout();
    const tabs = screen.getAllByRole("tab");
    for (const tab of tabs) {
      const controls = tab.getAttribute("aria-controls");
      expect(controls).toBeTruthy();
      // The controlled panel should exist in the DOM
      const panel = document.getElementById(controls!);
      expect(panel).toBeTruthy();
    }
  });

  it("inactive tabs have tabIndex -1", () => {
    renderLayout();
    const tabs = screen.getAllByRole("tab");
    const activeTab = tabs.find((t) => t.getAttribute("aria-selected") === "true");
    const inactiveTabs = tabs.filter((t) => t.getAttribute("aria-selected") === "false");

    expect(activeTab?.tabIndex).toBe(0);
    for (const tab of inactiveTabs) {
      expect(tab.tabIndex).toBe(-1);
    }
  });

  it("renders tablist with proper aria-label", () => {
    renderLayout();
    const tablist = screen.getByRole("tablist");
    expect(tablist.getAttribute("aria-label")).toBe("Analysis views");
  });
});
