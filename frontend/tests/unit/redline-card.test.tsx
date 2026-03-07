// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { RedlineCard } from "@/components/redline-card";
import type { AnalyzedClause, RedlineDecision } from "@/lib/types/analysis";

function makeClause(overrides: Partial<AnalyzedClause> = {}): AnalyzedClause {
  return {
    id: "clause-1",
    name: "Non-Compete",
    section: "Section 3",
    originalText: "Employee shall not compete for 5 years worldwide.",
    category: "non_compete",
    riskLevel: "HIGH",
    explanation: "Overly broad non-compete.",
    impact: "Restricts all future employment globally.",
    benchmark: "Typical non-competes are 1-2 years, limited geography.",
    redline: {
      suggestedText:
        "Employee shall not compete for 1 year within 50 miles of any company office.",
      rationale: "The original scope is overly broad and likely unenforceable.",
      negotiationNote:
        "Most jurisdictions limit non-competes to reasonable time and geography.",
    },
    ...overrides,
  };
}

const defaultProps = {
  onAccept: vi.fn(),
  onReject: vi.fn(),
  onModify: vi.fn(),
  onReset: vi.fn(),
};

describe("RedlineCard", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  // 1. Renders clause section, name, and risk badge
  it("renders clause section, name, and risk badge", () => {
    render(<RedlineCard clause={makeClause()} {...defaultProps} />);

    expect(screen.getByText("Section 3")).toBeTruthy();
    expect(screen.getByText("Non-Compete")).toBeTruthy();
    expect(screen.getByText("HIGH")).toBeTruthy();
  });

  // 2. Shows original text (red) and suggested text (green)
  it("shows original text and suggested text", () => {
    render(<RedlineCard clause={makeClause()} {...defaultProps} />);

    expect(screen.getByText("Original")).toBeTruthy();
    expect(
      screen.getByText("Employee shall not compete for 5 years worldwide.")
    ).toBeTruthy();
    expect(screen.getByText("Suggested")).toBeTruthy();
    expect(
      screen.getByText(
        "Employee shall not compete for 1 year within 50 miles of any company office."
      )
    ).toBeTruthy();
  });

  // 3. Shows rationale and negotiation note
  it("shows rationale and negotiation note", () => {
    render(<RedlineCard clause={makeClause()} {...defaultProps} />);

    expect(
      screen.getByText("The original scope is overly broad and likely unenforceable.")
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Most jurisdictions limit non-competes to reasonable time and geography."
      )
    ).toBeTruthy();
  });

  // 4. Accept button calls onAccept with clauseId
  it("calls onAccept with clauseId when Accept is clicked", () => {
    const onAccept = vi.fn();
    render(<RedlineCard clause={makeClause()} {...defaultProps} onAccept={onAccept} />);

    fireEvent.click(screen.getByText("Accept"));
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onAccept).toHaveBeenCalledWith("clause-1");
  });

  // 5. Reject button calls onReject with clauseId
  it("calls onReject with clauseId when Reject is clicked", () => {
    const onReject = vi.fn();
    render(<RedlineCard clause={makeClause()} {...defaultProps} onReject={onReject} />);

    fireEvent.click(screen.getByText("Reject"));
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onReject).toHaveBeenCalledWith("clause-1");
  });

  // 6. Modify button opens inline editor
  it("opens inline editor when Modify is clicked", () => {
    render(<RedlineCard clause={makeClause()} {...defaultProps} />);

    fireEvent.click(screen.getByText("Modify"));

    // Editor should now be visible with a textarea
    const textarea = screen.getByLabelText("Custom text for Section 3 Non-Compete");
    expect(textarea).toBeTruthy();
    expect((textarea as HTMLTextAreaElement).value).toBe(
      "Employee shall not compete for 1 year within 50 miles of any company office."
    );
  });

  // 7. Save in inline editor calls onModify with clauseId and text
  it("calls onModify with clauseId and text when Save is clicked in editor", () => {
    const onModify = vi.fn();
    render(<RedlineCard clause={makeClause()} {...defaultProps} onModify={onModify} />);

    fireEvent.click(screen.getByText("Modify"));

    const textarea = screen.getByLabelText("Custom text for Section 3 Non-Compete");
    fireEvent.change(textarea, {
      target: { value: "Custom modified text here." },
    });

    fireEvent.click(screen.getByText("Save"));

    expect(onModify).toHaveBeenCalledTimes(1);
    expect(onModify).toHaveBeenCalledWith("clause-1", "Custom modified text here.");
  });

  // 8. Cancel in inline editor closes it
  it("closes inline editor when Cancel is clicked", () => {
    render(<RedlineCard clause={makeClause()} {...defaultProps} />);

    fireEvent.click(screen.getByText("Modify"));

    // Editor is open
    expect(
      screen.getByLabelText("Custom text for Section 3 Non-Compete")
    ).toBeTruthy();

    fireEvent.click(screen.getByText("Cancel"));

    // Editor should be closed, action buttons should be back
    expect(
      screen.queryByLabelText("Custom text for Section 3 Non-Compete")
    ).toBeNull();
    expect(screen.getByText("Accept")).toBeTruthy();
    expect(screen.getByText("Reject")).toBeTruthy();
    expect(screen.getByText("Modify")).toBeTruthy();
  });

  // 9. Shows "Accepted" status when decision is accept
  it("shows Accepted status when decision is accept", () => {
    const decision: RedlineDecision = {
      clauseId: "clause-1",
      decision: "accept",
    };
    render(
      <RedlineCard clause={makeClause()} decision={decision} {...defaultProps} />
    );

    expect(screen.getByText("Accepted")).toBeTruthy();
  });

  // 10. Shows "Rejected" status when decision is reject
  it("shows Rejected status when decision is reject", () => {
    const decision: RedlineDecision = {
      clauseId: "clause-1",
      decision: "reject",
    };
    render(
      <RedlineCard clause={makeClause()} decision={decision} {...defaultProps} />
    );

    expect(screen.getByText("Rejected")).toBeTruthy();
  });

  // 11. Shows modified text when decision is modify
  it("shows modified text when decision is modify with modifiedText", () => {
    const decision: RedlineDecision = {
      clauseId: "clause-1",
      decision: "modify",
      modifiedText: "Attorney's custom language here.",
    };
    render(
      <RedlineCard clause={makeClause()} decision={decision} {...defaultProps} />
    );

    expect(screen.getByText("Your Modification")).toBeTruthy();
    expect(screen.getByText("Attorney's custom language here.")).toBeTruthy();
    expect(screen.getByText("Modified")).toBeTruthy();
  });

  // 12. Reset button calls onReset
  it("shows Reset button and calls onReset when decision is not pending", () => {
    const onReset = vi.fn();
    const decision: RedlineDecision = {
      clauseId: "clause-1",
      decision: "accept",
    };
    render(
      <RedlineCard
        clause={makeClause()}
        decision={decision}
        {...defaultProps}
        onReset={onReset}
      />
    );

    const resetBtn = screen.getByText("Reset");
    expect(resetBtn).toBeTruthy();

    fireEvent.click(resetBtn);
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onReset).toHaveBeenCalledWith("clause-1");
  });

  // 13. All buttons have correct aria-labels
  it("has correct aria-labels on all action buttons", () => {
    render(<RedlineCard clause={makeClause()} {...defaultProps} />);

    expect(
      screen.getByLabelText("Accept redline for Section 3 Non-Compete")
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Reject redline for Section 3 Non-Compete")
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Modify redline for Section 3 Non-Compete")
    ).toBeTruthy();
  });

  it("has correct aria-labels on Reset button when decision exists", () => {
    const decision: RedlineDecision = {
      clauseId: "clause-1",
      decision: "accept",
    };
    render(
      <RedlineCard clause={makeClause()} decision={decision} {...defaultProps} />
    );

    expect(
      screen.getByLabelText("Reset decision for Section 3 Non-Compete")
    ).toBeTruthy();
  });

  it("has correct aria-labels on inline editor buttons", () => {
    render(<RedlineCard clause={makeClause()} {...defaultProps} />);

    fireEvent.click(screen.getByText("Modify"));

    expect(
      screen.getByLabelText("Save custom text for Section 3 Non-Compete")
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Cancel editing Section 3 Non-Compete")
    ).toBeTruthy();
  });

  // 14. Returns null for clause without redline
  it("returns null for clause without redline", () => {
    const clauseNoRedline = makeClause({ redline: null });
    const { container } = render(
      <RedlineCard clause={clauseNoRedline} {...defaultProps} />
    );

    expect(container.innerHTML).toBe("");
  });

  // Additional: Reset button is not shown when decision is pending
  it("does not show Reset button when no decision exists", () => {
    render(<RedlineCard clause={makeClause()} {...defaultProps} />);

    expect(screen.queryByText("Reset")).toBeNull();
  });

  // Additional: Modify editor pre-fills with existing modifiedText when re-editing
  it("pre-fills editor with existing modifiedText when re-editing", () => {
    const decision: RedlineDecision = {
      clauseId: "clause-1",
      decision: "modify",
      modifiedText: "Previously modified text.",
    };
    render(
      <RedlineCard clause={makeClause()} decision={decision} {...defaultProps} />
    );

    fireEvent.click(screen.getByText("Modify"));

    const textarea = screen.getByLabelText("Custom text for Section 3 Non-Compete");
    expect((textarea as HTMLTextAreaElement).value).toBe("Previously modified text.");
  });
});
