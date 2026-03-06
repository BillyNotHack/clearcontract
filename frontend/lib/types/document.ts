export const DOCUMENT_TYPES = [
  "nda",
  "vendor_agreement",
  "employment_agreement",
  "commercial_lease",
  "consulting_agreement",
  "licensing_agreement",
  "other",
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  nda: "NDA / Confidentiality Agreement",
  vendor_agreement: "Vendor / Service Agreement",
  employment_agreement: "Employment Agreement",
  commercial_lease: "Commercial Lease",
  consulting_agreement: "Consulting Agreement",
  licensing_agreement: "Licensing Agreement",
  other: "Other / Unknown",
};

export interface ParsedDocument {
  /** Original file name */
  fileName: string;
  /** MIME type: application/pdf or application/vnd.openxmlformats-officedocument.wordprocessingml.document */
  mimeType: string;
  /** Extracted plain text from the document */
  text: string;
  /** Original file bytes (for tracked-changes output) */
  fileBytes: ArrayBuffer;
  /** File size in bytes */
  fileSize: number;
  /** Number of pages (PDF) or estimated pages (DOCX) */
  pageCount: number;
}

export const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 MB (FR15)

export const SUPPORTED_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;
