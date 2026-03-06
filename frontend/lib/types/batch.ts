import type { ParsedDocument } from "./document";
import type { AnalysisResult, RiskCounts } from "./analysis";

export type BatchItemStatus = "queued" | "parsing" | "processing" | "complete" | "error";

export interface BatchItem {
  /** Unique ID for this batch item */
  id: string;
  /** Original file reference */
  file: File;
  /** Status in the processing pipeline */
  status: BatchItemStatus;
  /** Parsed document (available after parsing) */
  parsedDocument: ParsedDocument | null;
  /** Analysis result (available after processing) */
  analysis: AnalysisResult | null;
  /** Risk counts (available after processing) */
  riskCounts: RiskCounts | null;
  /** Error message if status is "error" */
  error: string | null;
  /** Processing start time */
  startedAt: string | null;
  /** Processing completion time */
  completedAt: string | null;
}

export interface BatchState {
  /** All items in the batch */
  items: BatchItem[];
  /** Index of currently processing item (-1 if none) */
  currentIndex: number;
  /** Whether batch processing is active */
  isProcessing: boolean;
}
