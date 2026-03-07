import type { AnalysisResult } from "@/lib/types/analysis";
import type { DocumentType } from "@/lib/types/document";
import {
  streamConfidentialChat,
  type ConfidentialChatStreamChunk,
} from "@/lib/confidential-chat";

export type AnalysisProgress = {
  /** Accumulated character count (rough progress indicator) */
  tokensReceived: number;
  /** Whether streaming is active */
  isStreaming: boolean;
};

export type AnalysisStreamResult =
  | { type: "progress"; progress: AnalysisProgress }
  | { type: "complete"; result: AnalysisResult }
  | { type: "error"; error: string };

/**
 * Stream a legal document analysis via vLLM.
 *
 * Sends the document text as a chat completion request and streams back
 * the JSON analysis result. The system prompt instructs the model to
 * perform the 5-step analysis pipeline and return structured JSON.
 *
 * CRITICAL: This must only be called over an aTLS channel.
 */
export async function* analyzeDocument(
  documentText: string,
  options: {
    documentTypeOverride?: DocumentType;
    fetchImpl: typeof fetch;
    signal?: AbortSignal;
  }
): AsyncGenerator<AnalysisStreamResult, void, unknown> {
  const systemPromptText = buildAnalysisSystemPrompt();
  const userPromptText = buildAnalysisUserPrompt(
    documentText,
    options.documentTypeOverride
  );

  let accumulated = "";
  let tokensReceived = 0;

  for await (const chunk of streamConfidentialChat(
    {
      messages: [
        { role: "system", content: systemPromptText },
        { role: "user", content: userPromptText },
      ],
      temperature: 0.1, // Low temperature for consistent analysis
      max_tokens: 8192, // Legal analysis needs substantial output
      stream: true,
    },
    {
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    }
  )) {
    if (chunk.type === "delta") {
      accumulated += chunk.content;
      tokensReceived++;
      yield {
        type: "progress",
        progress: { tokensReceived, isStreaming: true },
      };
    } else if (chunk.type === "done") {
      // The done chunk from streamConfidentialChat includes the full accumulated content.
      // Fall back to locally accumulated text if done.content is empty (edge case).
      accumulated = chunk.content || accumulated;
      // Try to parse the accumulated JSON
      try {
        const result = parseAnalysisResult(accumulated);
        yield { type: "complete", result };
      } catch (err) {
        yield {
          type: "error",
          error: `Failed to parse analysis result: ${err instanceof Error ? err.message : "Invalid JSON response from model"}`,
        };
      }
    } else if (chunk.type === "error") {
      yield { type: "error", error: chunk.error };
    }
    // Ignore reasoning_delta chunks
  }
}

/**
 * Parse the accumulated model output into an AnalysisResult.
 * Handles common model output issues: markdown code fences, extra text.
 */
export function parseAnalysisResult(raw: string): AnalysisResult {
  let jsonStr = raw.trim();

  // Strip markdown code fences if present
  const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (fenceMatch) {
    jsonStr = fenceMatch[1].trim();
  }

  // Try to find JSON object if there's surrounding text
  if (!jsonStr.startsWith("{")) {
    const firstBrace = jsonStr.indexOf("{");
    if (firstBrace >= 0) {
      jsonStr = jsonStr.slice(firstBrace);
    }
  }
  if (!jsonStr.endsWith("}")) {
    const lastBrace = jsonStr.lastIndexOf("}");
    if (lastBrace >= 0) {
      jsonStr = jsonStr.slice(0, lastBrace + 1);
    }
  }

  const parsed = JSON.parse(jsonStr);

  // Validate required fields
  if (
    !parsed.documentType ||
    !parsed.overallRisk ||
    !Array.isArray(parsed.clauses) ||
    !parsed.summary
  ) {
    throw new Error(
      "Missing required fields in analysis result (documentType, overallRisk, clauses, summary)"
    );
  }

  // Validate enum values
  const validDocTypes = ["nda", "vendor_agreement", "employment_agreement", "commercial_lease", "consulting_agreement", "licensing_agreement", "other"];
  const validRiskLevels = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

  if (!validDocTypes.includes(parsed.documentType)) {
    parsed.documentType = "other"; // Fallback for unknown document types
  }
  if (!validRiskLevels.includes(parsed.overallRisk)) {
    throw new Error(`Invalid overallRisk value: "${parsed.overallRisk}". Expected LOW, MEDIUM, HIGH, or CRITICAL.`);
  }

  for (const clause of parsed.clauses) {
    if (!validRiskLevels.includes(clause.riskLevel)) {
      clause.riskLevel = "MEDIUM"; // Conservative fallback
    }
  }

  // Add analyzedAt if not present (pipeline responsibility, not model)
  if (!parsed.analyzedAt) {
    parsed.analyzedAt = new Date().toISOString();
  }

  return parsed as AnalysisResult;
}

/**
 * Build the system prompt for legal analysis.
 * This is a simplified version of the CVM-side prompt (Task 5).
 * In production, the CVM handles prompt construction; this is for the
 * direct-to-vLLM path used during development.
 */
function buildAnalysisSystemPrompt(): string {
  return `You are ClearContract, a legal document analysis engine. You analyze contracts and produce structured risk assessments.

## YOUR ROLE
You are an analysis tool, NOT a legal advisor. You surface risks, classify clauses against market-standard benchmarks, and suggest redline language. You never make legal judgments — the attorney makes every final decision.

## TASK
Given a legal document, analyze it and return a single JSON object with this structure:

{
  "documentType": "nda | vendor_agreement | employment_agreement | commercial_lease | consulting_agreement | licensing_agreement | other",
  "overallRisk": "LOW | MEDIUM | HIGH | CRITICAL",
  "clauses": [
    {
      "id": "clause-1",
      "name": "Clause Name",
      "section": "Section 1(a)",
      "originalText": "Exact text from document",
      "category": "confidentiality | non_compete | indemnification | etc",
      "riskLevel": "LOW | MEDIUM | HIGH | CRITICAL",
      "explanation": "Why this clause is risky (2-3 sentences)",
      "impact": "What happens if accepted as-is",
      "benchmark": "What market-standard looks like",
      "redline": null or { "suggestedText": "...", "rationale": "...", "negotiationNote": "..." }
    }
  ],
  "summary": "Executive summary (2-3 paragraphs)"
}

## RULES
1. Output ONLY valid JSON. No markdown, no commentary.
2. Extract EXACT original text — do not paraphrase.
3. Include EVERY clause — do not skip LOW risk.
4. Generate redlines ONLY for HIGH and CRITICAL clauses (set null for LOW/MEDIUM).
5. Be CONSERVATIVE — better to over-flag than under-flag.
6. Order clauses by document appearance.`;
}

function buildAnalysisUserPrompt(
  documentText: string,
  documentTypeOverride?: DocumentType
): string {
  let override = "";
  if (documentTypeOverride) {
    override = `\n\nIMPORTANT: The attorney has indicated this is a '${documentTypeOverride}'. Use this document type.\n`;
  }
  return `${override}
<document>
${documentText}
</document>

Analyze this document and return the JSON result.`;
}
