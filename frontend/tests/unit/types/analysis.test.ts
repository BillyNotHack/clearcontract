import { describe, it, expect } from "vitest";
import {
  computeRiskCounts,
  resolveClauseText,
  type AnalyzedClause,
  type RedlineDecision,
} from "@/lib/types/analysis";

const mockClause: AnalyzedClause = {
  id: "clause-1",
  name: "Confidential Information Definition",
  section: "Section 1(a)",
  originalText: "ALL information disclosed by Disclosing Party",
  category: "confidentiality",
  riskLevel: "CRITICAL",
  explanation: "Overly broad definition",
  impact: "Covers publicly available info",
  benchmark: "Non-public information with standard exclusions",
  redline: {
    suggestedText: "Non-public information disclosed by Disclosing Party that is marked as confidential",
    rationale: "Narrows scope to standard market terms",
    negotiationNote: "Standard request, likely accepted",
  },
};

describe("computeRiskCounts", () => {
  it("counts clauses by risk level", () => {
    const clauses: AnalyzedClause[] = [
      { ...mockClause, id: "1", riskLevel: "CRITICAL" },
      { ...mockClause, id: "2", riskLevel: "HIGH" },
      { ...mockClause, id: "3", riskLevel: "HIGH" },
      { ...mockClause, id: "4", riskLevel: "MEDIUM" },
      { ...mockClause, id: "5", riskLevel: "LOW" },
      { ...mockClause, id: "6", riskLevel: "LOW" },
      { ...mockClause, id: "7", riskLevel: "LOW" },
    ];
    const counts = computeRiskCounts(clauses);
    expect(counts).toEqual({ critical: 1, high: 2, medium: 1, low: 3, total: 7 });
  });

  it("handles empty array", () => {
    expect(computeRiskCounts([])).toEqual({ critical: 0, high: 0, medium: 0, low: 0, total: 0 });
  });
});

describe("resolveClauseText", () => {
  it("returns original text when no decision", () => {
    expect(resolveClauseText(mockClause, undefined)).toBe(mockClause.originalText);
  });

  it("returns original text when pending", () => {
    const decision: RedlineDecision = { clauseId: "clause-1", decision: "pending" };
    expect(resolveClauseText(mockClause, decision)).toBe(mockClause.originalText);
  });

  it("returns original text when rejected", () => {
    const decision: RedlineDecision = { clauseId: "clause-1", decision: "reject" };
    expect(resolveClauseText(mockClause, decision)).toBe(mockClause.originalText);
  });

  it("returns suggested text when accepted", () => {
    const decision: RedlineDecision = { clauseId: "clause-1", decision: "accept" };
    expect(resolveClauseText(mockClause, decision)).toBe(mockClause.redline!.suggestedText);
  });

  it("returns modified text when modified", () => {
    const decision: RedlineDecision = {
      clauseId: "clause-1",
      decision: "modify",
      modifiedText: "Custom attorney language here",
    };
    expect(resolveClauseText(mockClause, decision)).toBe("Custom attorney language here");
  });

  it("returns original for accept when no redline exists", () => {
    const noRedlineClause = { ...mockClause, redline: null };
    const decision: RedlineDecision = { clauseId: "clause-1", decision: "accept" };
    expect(resolveClauseText(noRedlineClause, decision)).toBe(noRedlineClause.originalText);
  });
});
