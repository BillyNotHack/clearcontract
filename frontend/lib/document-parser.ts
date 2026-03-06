import type { ParsedDocument } from "@/lib/types/document";
import { MAX_FILE_SIZE, SUPPORTED_MIME_TYPES } from "@/lib/types/document";

export class DocumentParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentParseError";
  }
}

/**
 * Validates a file before parsing.
 * Throws DocumentParseError if validation fails.
 */
export function validateFile(file: File): void {
  if (file.size > MAX_FILE_SIZE) {
    throw new DocumentParseError(
      `File size ${(file.size / 1024 / 1024).toFixed(1)} MB exceeds the 100 MB limit.`
    );
  }

  const mimeType = file.type || inferMimeType(file.name);
  if (!SUPPORTED_MIME_TYPES.includes(mimeType as (typeof SUPPORTED_MIME_TYPES)[number])) {
    throw new DocumentParseError(
      `Unsupported file type "${file.name.split(".").pop()}". ClearContract supports PDF and DOCX files.`
    );
  }
}

function inferMimeType(fileName: string): string {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "pdf") return "application/pdf";
  if (ext === "docx")
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return "";
}

/**
 * Parse a PDF file using pdf.js Web Worker.
 * Reuses the existing pdf.ts loadPdfjs pattern from Umbra.
 */
async function parsePdf(file: File): Promise<ParsedDocument> {
  const arrayBuffer = await file.arrayBuffer();

  // Dynamic import to avoid loading pdf.js until needed.
  // Cast needed because pdfjs-dist's type definitions use private identifiers
  // that conflict with the project's TS target setting.
  const pdfjsLib = (await import("pdfjs-dist")) as any;
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.mjs",
    import.meta.url
  ).toString();

  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const textParts: string[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item: any) => ("str" in item ? item.str : ""))
      .join(" ");
    textParts.push(pageText);
  }

  return {
    fileName: file.name,
    mimeType: "application/pdf",
    text: textParts.join("\n\n"),
    fileBytes: arrayBuffer,
    fileSize: file.size,
    pageCount: pdf.numPages,
  };
}

/**
 * Parse a DOCX file using mammoth.js Web Worker.
 */
async function parseDocx(file: File): Promise<ParsedDocument> {
  const arrayBuffer = await file.arrayBuffer();
  const mammoth = await import("mammoth");

  const result = await mammoth.extractRawText({ arrayBuffer });
  const text = result.value;

  // Estimate page count: ~3000 chars per page for legal documents
  const estimatedPages = Math.max(1, Math.ceil(text.length / 3000));

  return {
    fileName: file.name,
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    text,
    fileBytes: arrayBuffer,
    fileSize: file.size,
    pageCount: estimatedPages,
  };
}

/**
 * Parse a document file (PDF or DOCX) entirely in the browser.
 * No plaintext leaves the browser — this is a privacy invariant.
 */
export async function parseDocument(file: File): Promise<ParsedDocument> {
  validateFile(file);

  const mimeType = file.type || inferMimeType(file.name);

  if (mimeType === "application/pdf") {
    return parsePdf(file);
  }

  if (
    mimeType ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return parseDocx(file);
  }

  throw new DocumentParseError(`Unsupported file type: ${mimeType}`);
}
