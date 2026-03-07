// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { BatchResultsDashboard } from "@/components/batch-results-dashboard";
import type { BatchItem } from "@/lib/types/batch";
import type { AnalysisResult } from "@/lib/types/analysis";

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

afterEach(() => {
  cleanup();
});

describe("BatchResultsDashboard", () => {
  it("renders completed items in a table", () => {
    const items = [
      makeItem({ id: "item-1", file: makeFile("contract-a.pdf") }),
      makeItem({ id: "item-2", file: makeFile("contract-b.pdf") }),
    ];

    render(
      <BatchResultsDashboard items={items} onView={vi.fn()} onDownload={vi.fn()} />,
    );

    expect(screen.getByText("contract-a.pdf")).toBeDefined();
    expect(screen.getByText("contract-b.pdf")).toBeDefined();
  });

  it("shows empty state when no completed items", () => {
    const items = [
      makeItem({ id: "item-1", status: "queued" }),
      makeItem({ id: "item-2", status: "processing" }),
    ];

    render(
      <BatchResultsDashboard items={items} onView={vi.fn()} onDownload={vi.fn()} />,
    );

    expect(screen.getByText("No completed analyses yet.")).toBeDefined();
  });

  it("shows risk badge for each completed item", () => {
    const items = [makeItem()];

    render(
      <BatchResultsDashboard items={items} onView={vi.fn()} onDownload={vi.fn()} />,
    );

    // The RiskBadge renders the level text (e.g. "HIGH")
    expect(screen.getByText("HIGH")).toBeDefined();
  });

  it("calls onView when View button is clicked", () => {
    const onView = vi.fn();
    const items = [makeItem({ id: "test-id-123" })];

    render(
      <BatchResultsDashboard items={items} onView={onView} onDownload={vi.fn()} />,
    );

    fireEvent.click(screen.getByText("View"));
    expect(onView).toHaveBeenCalledWith("test-id-123");
  });

  it("calls onDownload when Download button is clicked", () => {
    const onDownload = vi.fn();
    const items = [makeItem({ id: "test-id-456" })];

    render(
      <BatchResultsDashboard items={items} onView={vi.fn()} onDownload={onDownload} />,
    );

    fireEvent.click(screen.getByText("Download"));
    expect(onDownload).toHaveBeenCalledWith("test-id-456");
  });

  it("filters out non-complete items", () => {
    const items = [
      makeItem({ id: "complete-1", file: makeFile("done.pdf"), status: "complete" }),
      makeItem({ id: "queued-1", file: makeFile("queued.pdf"), status: "queued" }),
      makeItem({ id: "error-1", file: makeFile("error.pdf"), status: "error" }),
      makeItem({ id: "processing-1", file: makeFile("processing.pdf"), status: "processing" }),
    ];

    render(
      <BatchResultsDashboard items={items} onView={vi.fn()} onDownload={vi.fn()} />,
    );

    expect(screen.getByText("done.pdf")).toBeDefined();
    expect(screen.queryByText("queued.pdf")).toBeNull();
    expect(screen.queryByText("error.pdf")).toBeNull();
    expect(screen.queryByText("processing.pdf")).toBeNull();
  });

  it("displays risk counts for each item", () => {
    const items = [makeItem()];

    const { container } = render(
      <BatchResultsDashboard items={items} onView={vi.fn()} onDownload={vi.fn()} />,
    );

    // The analysis has 1 CRITICAL, 1 HIGH, 0 MEDIUM, 1 LOW clause
    const row = container.querySelector("tbody tr");
    expect(row).toBeDefined();
    const cells = row!.querySelectorAll("td");
    // Columns: name, type, risk, crit, high, med, low, actions
    expect(cells[3].textContent).toBe("1"); // critical
    expect(cells[4].textContent).toBe("1"); // high
    expect(cells[5].textContent).toBe("0"); // medium
    expect(cells[6].textContent).toBe("1"); // low
  });

  it("displays document type from analysis", () => {
    const items = [
      makeItem({
        analysis: makeAnalysis({ documentType: "vendor_agreement" }),
      }),
    ];

    render(
      <BatchResultsDashboard items={items} onView={vi.fn()} onDownload={vi.fn()} />,
    );

    expect(screen.getByText("vendor agreement")).toBeDefined();
  });
});
