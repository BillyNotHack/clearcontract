import type { DocumentType, ParsedDocument } from "./document";

export const RISK_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const RISK_COLORS: Record<RiskLevel, string> = {
  LOW: "text-green-600 bg-green-50 border-green-200",
  MEDIUM: "text-yellow-600 bg-yellow-50 border-yellow-200",
  HIGH: "text-orange-600 bg-orange-50 border-orange-200",
  CRITICAL: "text-red-600 bg-red-50 border-red-200",
};

export const RISK_INDICATORS: Record<RiskLevel, string> = {
  LOW: "LOW",
  MEDIUM: "MED",
  HIGH: "HIGH",
  CRITICAL: "CRIT",
};

export interface Redline {
  /** Suggested replacement text */
  suggestedText: string;
  /** Why this change is recommended */
  rationale: string;
  /** How the counterparty is likely to respond */
  negotiationNote: string;
}

export interface AnalyzedClause {
  /** Unique ID for this clause (e.g., "clause-1", "clause-2") */
  id: string;
  /** Clause name (e.g., "Confidential Information Definition") */
  name: string;
  /** Section reference in the original document (e.g., "Section 1(a)", "Article 4.2") */
  section: string;
  /** The original text of the clause from the uploaded document */
  originalText: string;
  /** Clause category (e.g., "confidentiality", "non_compete", "indemnification") */
  category: string;
  /** Risk level assigned by the model */
  riskLevel: RiskLevel;
  /** 2-3 sentence plain-language explanation of why this clause is flagged */
  explanation: string;
  /** What happens to the client if this clause is accepted as-is */
  impact: string;
  /** What market-standard language looks like for this clause type */
  benchmark: string;
  /** Redline suggestion — only present for HIGH and CRITICAL clauses */
  redline: Redline | null;
}

export interface AnalysisResult {
  /** Auto-detected document type */
  documentType: DocumentType;
  /** Overall document risk assessment */
  overallRisk: RiskLevel;
  /** All clauses found in the document, ordered by appearance */
  clauses: AnalyzedClause[];
  /** Executive summary: 2-3 paragraphs */
  summary: string;
  /** Timestamp of analysis completion (ISO 8601) */
  analyzedAt: string;
}

/** Counts of clauses by risk level */
export interface RiskCounts {
  critical: number;
  high: number;
  medium: number;
  low: number;
  total: number;
}

export function computeRiskCounts(clauses: AnalyzedClause[]): RiskCounts {
  return {
    critical: clauses.filter((c) => c.riskLevel === "CRITICAL").length,
    high: clauses.filter((c) => c.riskLevel === "HIGH").length,
    medium: clauses.filter((c) => c.riskLevel === "MEDIUM").length,
    low: clauses.filter((c) => c.riskLevel === "LOW").length,
    total: clauses.length,
  };
}

export type RedlineDecisionType = "pending" | "accept" | "reject" | "modify";

export interface RedlineDecision {
  /** References AnalyzedClause.id */
  clauseId: string;
  /** Attorney's decision */
  decision: RedlineDecisionType;
  /** If decision is "modify", the attorney's custom text */
  modifiedText?: string;
}

/** Complete review state for a single document */
export interface ReviewState {
  /** The parsed document */
  document: ParsedDocument;
  /** Analysis result from the CVM */
  analysis: AnalysisResult;
  /** Attorney's redline decisions, keyed by clause ID */
  decisions: Record<string, RedlineDecision>;
  /** Whether the document type was manually overridden */
  documentTypeOverridden: boolean;
}

/**
 * Returns the final text for a clause after applying the attorney's decision.
 * - accept: use the redline's suggestedText
 * - reject: use the original text
 * - modify: use the attorney's modifiedText
 * - pending: use the original text (no change yet)
 */
export function resolveClauseText(
  clause: AnalyzedClause,
  decision: RedlineDecision | undefined
): string {
  if (!decision || decision.decision === "pending" || decision.decision === "reject") {
    return clause.originalText;
  }
  if (decision.decision === "accept" && clause.redline) {
    return clause.redline.suggestedText;
  }
  if (decision.decision === "modify" && decision.modifiedText) {
    return decision.modifiedText;
  }
  return clause.originalText;
}
