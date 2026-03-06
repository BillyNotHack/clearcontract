import { describe, it, expect } from "vitest";
import { validateFile, DocumentParseError } from "@/lib/document-parser";

// Create mock File objects
function createMockFile(name: string, size: number, type: string): File {
  const content = new ArrayBuffer(Math.min(size, 100)); // Don't actually allocate large buffers
  const file = new File([content], name, { type });
  // Override size since File constructor uses content length
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("validateFile", () => {
  it("accepts a valid PDF file", () => {
    const file = createMockFile("contract.pdf", 1024 * 1024, "application/pdf");
    expect(() => validateFile(file)).not.toThrow();
  });

  it("accepts a valid DOCX file", () => {
    const file = createMockFile(
      "contract.docx",
      1024 * 1024,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    expect(() => validateFile(file)).not.toThrow();
  });

  it("rejects files over 100 MB", () => {
    const file = createMockFile(
      "huge.pdf",
      101 * 1024 * 1024,
      "application/pdf"
    );
    expect(() => validateFile(file)).toThrow(DocumentParseError);
    expect(() => validateFile(file)).toThrow("100 MB limit");
  });

  it("rejects unsupported file types", () => {
    const file = createMockFile("document.txt", 1024, "text/plain");
    expect(() => validateFile(file)).toThrow(DocumentParseError);
    expect(() => validateFile(file)).toThrow("Unsupported file type");
  });

  it("infers PDF type from extension when MIME is empty", () => {
    const file = createMockFile("contract.pdf", 1024, "");
    expect(() => validateFile(file)).not.toThrow();
  });

  it("infers DOCX type from extension when MIME is empty", () => {
    const file = createMockFile("contract.docx", 1024, "");
    expect(() => validateFile(file)).not.toThrow();
  });
});
