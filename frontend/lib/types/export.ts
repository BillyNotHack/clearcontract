import type { ParsedDocument } from "./document";
import type { AnalysisResult, RedlineDecision } from "./analysis";

export type ExportFormat = "risk_report_pdf" | "redlined_docx" | "clean_docx" | "batch_csv";

export interface ExportRequest {
  format: ExportFormat;
  document: ParsedDocument;
  analysis: AnalysisResult;
  decisions: Record<string, RedlineDecision>;
}

export interface BatchExportRequest {
  /** All completed review states */
  reviews: Array<{
    document: ParsedDocument;
    analysis: AnalysisResult;
    decisions: Record<string, RedlineDecision>;
  }>;
  /** Whether to include individual reports in the ZIP */
  includeIndividual: boolean;
  /** Whether to include the batch summary CSV */
  includeSummary: boolean;
}
