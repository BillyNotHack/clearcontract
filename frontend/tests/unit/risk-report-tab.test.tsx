// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { RiskReportTab } from "@/components/risk-report-tab";
import { RiskBadge } from "@/components/risk-badge";
import type { AnalysisResult, AnalyzedClause } from "@/lib/types/analysis";

function makeClause(overrides: Partial<AnalyzedClause> & { id: string }): AnalyzedClause {
  return {
    name: "Test Clause",
    section: "Section 1",
    originalText: "Original text.",
    category: "general",
    riskLevel: "LOW",
    explanation: "This clause is standard.",
    impact: "No significant impact.",
    benchmark: "Standard market language.",
    redline: null,
    ...overrides,
  };
}

const mockClauses: AnalyzedClause[] = [
  makeClause({
    id: "clause-1",
    name: "Non-Compete",
    section: "Section 3",
    riskLevel: "CRITICAL",
    explanation: "Overly broad non-compete restricts all future employment.",
  }),
  makeClause({
    id: "clause-2",
    name: "Indemnification",
    section: "Section 2",
    riskLevel: "HIGH",
    explanation: "One-sided indemnification favoring the other party.",
  }),
  makeClause({
    id: "clause-3",
    name: "Payment Terms",
    section: "Section 4",
    riskLevel: "MEDIUM",
    explanation: "Payment terms slightly below market standard.",
  }),
  makeClause({
    id: "clause-4",
    name: "Confidentiality",
    section: "Section 1",
    riskLevel: "LOW",
    explanation: "Standard mutual confidentiality provisions.",
  }),
];

const mockResult: AnalysisResult = {
  documentType: "nda",
  overallRisk: "HIGH",
  clauses: mockClauses,
  summary: "This contract has several risky clauses that need attention.",
  analyzedAt: "2026-03-07T12:00:00Z",
};

describe("RiskBadge", () => {
  afterEach(() => {
    cleanup();
  });

  // 4. RiskBadge shows both color class and text label
  it("shows both color class and text label for each risk level", () => {
    const levels = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
    const expectedColors = {
      CRITICAL: { bg: "bg-red-100", text: "text-red-800", border: "border-red-200" },
      HIGH: { bg: "bg-orange-100", text: "text-orange-800", border: "border-orange-200" },
      MEDIUM: { bg: "bg-yellow-100", text: "text-yellow-800", border: "border-yellow-200" },
      LOW: { bg: "bg-green-100", text: "text-green-800", border: "border-green-200" },
    };

    for (const level of levels) {
      const { container } = render(<RiskBadge level={level} />);
      const badge = container.querySelector("span")!;

      // Text label is present
      expect(badge.textContent).toBe(level);

      // Color classes are applied
      const colors = expectedColors[level];
      expect(badge.classList.contains(colors.bg)).toBe(true);
      expect(badge.classList.contains(colors.text)).toBe(true);
      expect(badge.classList.contains(colors.border)).toBe(true);

      cleanup();
    }
  });
});

describe("RiskReportTab", () => {
  afterEach(() => {
    cleanup();
  });

  // 1. Renders overall risk banner with correct risk level
  it("renders overall risk banner with correct risk level", () => {
    render(<RiskReportTab result={mockResult} />);
    expect(screen.getByText("Overall Risk: HIGH")).toBeTruthy();
  });

  // 2. Renders risk counts in banner
  it("renders risk counts in the banner", () => {
    render(<RiskReportTab result={mockResult} />);
    expect(screen.getByText(/1 Critical/)).toBeTruthy();
    expect(screen.getByText(/1 High/)).toBeTruthy();
    expect(screen.getByText(/1 Medium/)).toBeTruthy();
    expect(screen.getByText(/1 Low/)).toBeTruthy();
    expect(screen.getByText("4 clauses")).toBeTruthy();
  });

  // 3. Renders all clauses in the table
  it("renders all clauses in the table", () => {
    render(<RiskReportTab result={mockResult} />);
    expect(screen.getByText("Non-Compete")).toBeTruthy();
    expect(screen.getByText("Indemnification")).toBeTruthy();
    expect(screen.getByText("Payment Terms")).toBeTruthy();
    expect(screen.getByText("Confidentiality")).toBeTruthy();
  });

  // 5. Filter: unchecking LOW hides LOW-risk clauses
  it("hides LOW-risk clauses when LOW filter is unchecked", () => {
    render(<RiskReportTab result={mockResult} />);

    // All clauses visible initially
    expect(screen.getByText("Confidentiality")).toBeTruthy();

    // Find the LOW checkbox — it's the one next to the LOW badge
    const checkboxes = screen.getAllByRole("checkbox");
    // Checkboxes are in order: CRITICAL, HIGH, MEDIUM, LOW
    const lowCheckbox = checkboxes[3];

    fireEvent.click(lowCheckbox);

    // LOW clause should be gone
    expect(screen.queryByText("Confidentiality")).toBeNull();

    // Other clauses still visible
    expect(screen.getByText("Non-Compete")).toBeTruthy();
    expect(screen.getByText("Indemnification")).toBeTruthy();
    expect(screen.getByText("Payment Terms")).toBeTruthy();
  });

  // 6. Sort: clicking Risk Level column sorts (CRITICAL first by default)
  it("sorts by risk level with CRITICAL first by default", () => {
    const { container } = render(<RiskReportTab result={mockResult} />);

    // Get all table rows in tbody
    const tbody = container.querySelector("tbody")!;
    const rows = tbody.querySelectorAll("tr");

    // Default sort: risk ascending (CRITICAL=0, HIGH=1, MEDIUM=2, LOW=3)
    expect(rows[0].textContent).toContain("Non-Compete"); // CRITICAL
    expect(rows[1].textContent).toContain("Indemnification"); // HIGH
    expect(rows[2].textContent).toContain("Payment Terms"); // MEDIUM
    expect(rows[3].textContent).toContain("Confidentiality"); // LOW
  });

  it("reverses sort order when clicking Risk Level column header", () => {
    const { container } = render(<RiskReportTab result={mockResult} />);

    // Click Risk Level header to reverse sort (now desc = LOW first)
    const riskHeader = screen.getByText("Risk Level");
    fireEvent.click(riskHeader);

    const tbody = container.querySelector("tbody")!;
    const rows = tbody.querySelectorAll("tr");

    // After clicking: desc means LOW first
    expect(rows[0].textContent).toContain("Confidentiality"); // LOW
    expect(rows[3].textContent).toContain("Non-Compete"); // CRITICAL
  });

  // 7. Table uses semantic HTML (<table>, <thead>, <th>, <tbody>)
  it("uses semantic HTML table elements", () => {
    const { container } = render(<RiskReportTab result={mockResult} />);

    expect(container.querySelector("table")).toBeTruthy();
    expect(container.querySelector("thead")).toBeTruthy();
    expect(container.querySelector("tbody")).toBeTruthy();

    const thElements = container.querySelectorAll("th");
    expect(thElements.length).toBe(5); // Section, Clause, Risk Level, Issue Summary, Action

    // All sortable th elements have scope="col"
    thElements.forEach((th) => {
      expect(th.getAttribute("scope")).toBe("col");
    });
  });

  // 8. aria-sort attribute present on sortable column headers
  it("has aria-sort attribute on sortable column headers", () => {
    render(<RiskReportTab result={mockResult} />);

    const sectionHeader = screen.getByText("Section");
    const clauseHeader = screen.getByText("Clause");
    const riskHeader = screen.getByText("Risk Level");

    // Default sort is on risk, so risk header should be "ascending"
    expect(riskHeader.getAttribute("aria-sort")).toBe("ascending");

    // Other sortable headers should be "none"
    expect(sectionHeader.getAttribute("aria-sort")).toBe("none");
    expect(clauseHeader.getAttribute("aria-sort")).toBe("none");

    // Non-sortable headers (Issue Summary, Action) should NOT have aria-sort
    const issueSummaryHeader = screen.getByText("Issue Summary");
    const actionHeader = screen.getByText("Action");
    expect(issueSummaryHeader.getAttribute("aria-sort")).toBeNull();
    expect(actionHeader.getAttribute("aria-sort")).toBeNull();
  });

  // 9. Clause rows are focusable (tabIndex)
  it("renders clause rows with tabIndex for keyboard accessibility", () => {
    const { container } = render(<RiskReportTab result={mockResult} />);

    const tbody = container.querySelector("tbody")!;
    const rows = tbody.querySelectorAll("tr");

    rows.forEach((row) => {
      expect(row.getAttribute("tabindex")).toBe("0");
    });
  });

  // 10. onClauseSelect called when clicking a row
  it("calls onClauseSelect when clicking a clause row", () => {
    const onClauseSelect = vi.fn();
    render(<RiskReportTab result={mockResult} onClauseSelect={onClauseSelect} />);

    // Click on the Non-Compete row
    fireEvent.click(screen.getByText("Non-Compete"));

    expect(onClauseSelect).toHaveBeenCalledTimes(1);
    expect(onClauseSelect).toHaveBeenCalledWith("clause-1");
  });

  it("calls onClauseSelect when pressing Enter on a clause row", () => {
    const onClauseSelect = vi.fn();
    const { container } = render(
      <RiskReportTab result={mockResult} onClauseSelect={onClauseSelect} />
    );

    const tbody = container.querySelector("tbody")!;
    const firstRow = tbody.querySelector("tr")!;

    fireEvent.keyDown(firstRow, { key: "Enter" });

    expect(onClauseSelect).toHaveBeenCalledTimes(1);
    expect(onClauseSelect).toHaveBeenCalledWith("clause-1");
  });

  it("calls onClauseSelect when pressing Space on a clause row", () => {
    const onClauseSelect = vi.fn();
    const { container } = render(
      <RiskReportTab result={mockResult} onClauseSelect={onClauseSelect} />
    );

    const tbody = container.querySelector("tbody")!;
    const firstRow = tbody.querySelector("tr")!;

    fireEvent.keyDown(firstRow, { key: " " });

    expect(onClauseSelect).toHaveBeenCalledTimes(1);
    expect(onClauseSelect).toHaveBeenCalledWith("clause-1");
  });

  // 11. Empty state when all filters unchecked
  it("shows empty state message when all filters are unchecked", () => {
    render(<RiskReportTab result={mockResult} />);

    // Uncheck all filters
    const checkboxes = screen.getAllByRole("checkbox");
    checkboxes.forEach((cb) => fireEvent.click(cb));

    expect(screen.getByText("No clauses match the selected filters.")).toBeTruthy();
  });

  // Additional: sort by section
  it("sorts by section when Section header is clicked", () => {
    const { container } = render(<RiskReportTab result={mockResult} />);

    fireEvent.click(screen.getByText("Section"));

    const tbody = container.querySelector("tbody")!;
    const rows = tbody.querySelectorAll("tr");

    // Alphabetical ascending: Section 1, Section 2, Section 3, Section 4
    expect(rows[0].textContent).toContain("Confidentiality"); // Section 1
    expect(rows[1].textContent).toContain("Indemnification"); // Section 2
    expect(rows[2].textContent).toContain("Non-Compete"); // Section 3
    expect(rows[3].textContent).toContain("Payment Terms"); // Section 4
  });

  // Additional: banner has correct background color
  it("renders banner with correct color class for overall risk", () => {
    const { container } = render(<RiskReportTab result={mockResult} />);
    const banner = container.querySelector(".bg-orange-500");
    expect(banner).toBeTruthy();
    expect(banner!.textContent).toContain("Overall Risk: HIGH");
  });
});
