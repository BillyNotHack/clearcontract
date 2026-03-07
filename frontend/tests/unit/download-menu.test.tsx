// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import React from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { DownloadMenu } from "@/components/download-menu";
import type { AnalysisResult } from "@/lib/types/analysis";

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
  ],
  summary: "This NDA has significant risk areas.",
  analyzedAt: "2025-06-01T12:00:00.000Z",
};

const defaultProps = {
  result: mockResult,
  decisions: {},
  documentName: "test-contract.pdf",
  originalText: "The parties shall maintain confidentiality.",
};

describe("DownloadMenu", () => {
  afterEach(() => {
    cleanup();
  });

  // 1. Renders "Download" button
  it("renders a Download button", () => {
    render(<DownloadMenu {...defaultProps} />);
    expect(screen.getByText("Download")).toBeTruthy();
  });

  // 2. Opens menu on click with 3 items
  it("opens menu on click with 3 menu items", () => {
    render(<DownloadMenu {...defaultProps} />);

    // Menu should not be visible initially
    expect(screen.queryByRole("menu")).toBeNull();

    // Click the button
    fireEvent.click(screen.getByText("Download"));

    // Menu should now be visible
    expect(screen.getByRole("menu")).toBeTruthy();

    // Should have 3 menu items
    const items = screen.getAllByRole("menuitem");
    expect(items).toHaveLength(3);
  });

  // 3. Menu button has aria-expanded and aria-haspopup
  it("has aria-expanded and aria-haspopup attributes on trigger button", () => {
    render(<DownloadMenu {...defaultProps} />);

    const button = screen.getByText("Download");
    expect(button.getAttribute("aria-haspopup")).toBe("true");
    expect(button.getAttribute("aria-expanded")).toBe("false");

    // Open the menu
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  // 4. Each menu item has role="menuitem"
  it("each menu item has role menuitem", () => {
    render(<DownloadMenu {...defaultProps} />);
    fireEvent.click(screen.getByText("Download"));

    const items = screen.getAllByRole("menuitem");
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(item.getAttribute("role")).toBe("menuitem");
    }
  });

  // 5. Closes menu on outside click
  it("closes menu on outside click", () => {
    render(<DownloadMenu {...defaultProps} />);

    // Open the menu
    fireEvent.click(screen.getByText("Download"));
    expect(screen.getByRole("menu")).toBeTruthy();

    // Click outside the menu
    fireEvent.mouseDown(document.body);

    // Menu should be closed
    expect(screen.queryByRole("menu")).toBeNull();
  });

  // 6. Menu items are correct
  it("displays the correct menu item labels", () => {
    render(<DownloadMenu {...defaultProps} />);
    fireEvent.click(screen.getByText("Download"));

    expect(screen.getByText("Risk Report (PDF)")).toBeTruthy();
    expect(screen.getByText("Redlined Document (DOCX)")).toBeTruthy();
    expect(screen.getByText("Clean Document (DOCX)")).toBeTruthy();
  });
});
