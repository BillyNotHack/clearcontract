import type { BatchItem } from "@/lib/types/batch";
import type { RedlineDecision } from "@/lib/types/analysis";
import { computeRiskCounts } from "@/lib/types/analysis";

/**
 * Generate a batch summary CSV.
 * Columns: Document Name, Type, Overall Risk, Critical, High, Medium, Low, Total Clauses
 */
export function generateBatchCsv(items: BatchItem[]): string {
  const header =
    "Document Name,Type,Overall Risk,Critical,High,Medium,Low,Total Clauses";
  const rows = items
    .filter((i) => i.status === "complete" && i.analysis)
    .map((item) => {
      const analysis = item.analysis!;
      const counts = computeRiskCounts(analysis.clauses);
      return [
        `"${item.file.name.replace(/"/g, '""')}"`,
        analysis.documentType,
        analysis.overallRisk,
        counts.critical,
        counts.high,
        counts.medium,
        counts.low,
        counts.total,
      ].join(",");
    });
  return [header, ...rows].join("\n");
}

/**
 * Generate a ZIP file with all results.
 * Each document gets: risk_report.pdf, redlined.docx, clean.docx
 */
export async function generateBatchZip(
  items: BatchItem[],
  decisions: Record<string, Record<string, RedlineDecision>>,
): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const { generatePdfReport, getPdfReportFilename } = await import(
    "./pdf-report"
  );
  const { generateRedlinedDocx, getRedlinedDocxFilename } = await import(
    "./docx-redlined"
  );
  const { generateCleanDocx, getCleanDocxFilename } = await import(
    "./docx-clean"
  );

  const zip = new JSZip();

  for (const item of items) {
    if (item.status !== "complete" || !item.analysis) continue;

    const baseName = item.file.name.replace(/\.[^.]+$/, "");
    const folder = zip.folder(baseName);
    if (!folder) continue;

    const itemDecisions = decisions[item.id] ?? {};
    // Note: originalText not available from BatchItem — use parsed document text or empty string
    const originalText = item.parsedDocument?.text ?? "";

    // PDF report
    const pdfBlob = await generatePdfReport(
      item.analysis,
      item.file.name,
      itemDecisions,
    );
    folder.file(getPdfReportFilename(item.file.name), pdfBlob);

    // Redlined DOCX
    const redlinedBlob = await generateRedlinedDocx(
      item.analysis,
      item.file.name,
      itemDecisions,
      originalText,
    );
    folder.file(getRedlinedDocxFilename(item.file.name), redlinedBlob);

    // Clean DOCX
    const cleanBlob = await generateCleanDocx(
      item.analysis,
      item.file.name,
      itemDecisions,
      originalText,
    );
    folder.file(getCleanDocxFilename(item.file.name), cleanBlob);
  }

  return zip.generateAsync({ type: "blob" });
}

export function getBatchCsvFilename(): string {
  return `clearcontract-batch-summary-${new Date().toISOString().slice(0, 10)}.csv`;
}

export function getBatchZipFilename(): string {
  return `clearcontract-batch-results-${new Date().toISOString().slice(0, 10)}.zip`;
}
