// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { DocumentUpload } from "@/components/document-upload";
import type { ParsedDocument } from "@/lib/types/document";

const mockDocument: ParsedDocument = {
  fileName: "contract.pdf",
  mimeType: "application/pdf",
  text: "This is a contract.",
  fileBytes: new ArrayBuffer(1024),
  fileSize: 2 * 1024 * 1024, // 2 MB
  pageCount: 5,
};

const noop = () => {};

describe("DocumentUpload", () => {
  afterEach(() => {
    cleanup();
  });

  // 1. Renders disabled state when isVerified is false
  it("renders disabled state with waiting message when isVerified is false", () => {
    render(
      <DocumentUpload
        isVerified={false}
        state="disabled"
        error={null}
        document={null}
        onFile={noop}
        onReset={noop}
      />
    );
    expect(
      screen.getByText(
        "Waiting for enclave verification before upload is enabled..."
      )
    ).toBeTruthy();
  });

  // 2. Renders ready state when isVerified is true
  it("renders ready state with drop zone when isVerified is true", () => {
    render(
      <DocumentUpload
        isVerified={true}
        state="ready"
        error={null}
        document={null}
        onFile={noop}
        onReset={noop}
      />
    );
    expect(screen.getByText("Drop your contract here")).toBeTruthy();
    expect(screen.getByText(/or click to browse/)).toBeTruthy();
  });

  // 3. Has aria-disabled="true" in disabled state
  it("has aria-disabled='true' when not verified", () => {
    render(
      <DocumentUpload
        isVerified={false}
        state="disabled"
        error={null}
        document={null}
        onFile={noop}
        onReset={noop}
      />
    );
    const dropZone = screen.getByRole("button", {
      name: "Upload contract document",
    });
    expect(dropZone.getAttribute("aria-disabled")).toBe("true");
  });

  // 4. Has role="button" and tabIndex in ready state
  it("has role='button' and tabIndex={0} in ready state", () => {
    render(
      <DocumentUpload
        isVerified={true}
        state="ready"
        error={null}
        document={null}
        onFile={noop}
        onReset={noop}
      />
    );
    const dropZone = screen.getByRole("button", {
      name: "Upload contract document",
    });
    expect(dropZone).toBeTruthy();
    expect(dropZone.getAttribute("tabindex")).toBe("0");
  });

  // 5. Calls onFile when a file is dropped
  it("calls onFile when a file is dropped on the drop zone", () => {
    const onFile = vi.fn();
    const testFile = new File(["content"], "test.pdf", {
      type: "application/pdf",
    });

    render(
      <DocumentUpload
        isVerified={true}
        state="ready"
        error={null}
        document={null}
        onFile={onFile}
        onReset={noop}
      />
    );

    const dropZone = screen.getByRole("button", {
      name: "Upload contract document",
    });

    fireEvent.drop(dropZone, {
      dataTransfer: {
        files: [testFile],
      },
    });

    expect(onFile).toHaveBeenCalledTimes(1);
    expect(onFile).toHaveBeenCalledWith(testFile);
  });

  // 6. Calls onFile when file is selected via input
  it("calls onFile when a file is selected via the file input", () => {
    const onFile = vi.fn();
    const testFile = new File(["content"], "test.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

    render(
      <DocumentUpload
        isVerified={true}
        state="ready"
        error={null}
        document={null}
        onFile={onFile}
        onReset={noop}
      />
    );

    const fileInput = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    fireEvent.change(fileInput, {
      target: { files: [testFile] },
    });

    expect(onFile).toHaveBeenCalledTimes(1);
    expect(onFile).toHaveBeenCalledWith(testFile);
  });

  // 7. Shows parsing spinner when state is "parsing"
  it("shows parsing spinner and message when state is 'parsing'", () => {
    const { container } = render(
      <DocumentUpload
        isVerified={true}
        state="parsing"
        error={null}
        document={null}
        onFile={noop}
        onReset={noop}
      />
    );
    expect(screen.getByText("Parsing document in browser...")).toBeTruthy();
    expect(
      screen.getByText(
        "Your document never leaves the browser during parsing."
      )
    ).toBeTruthy();
    // Check for spinner (animate-spin class)
    const spinner = container.querySelector(".animate-spin");
    expect(spinner).toBeTruthy();
  });

  // 8. Shows document summary when state is "done"
  it("shows document summary when state is 'done'", () => {
    render(
      <DocumentUpload
        isVerified={true}
        state="done"
        error={null}
        document={mockDocument}
        onFile={noop}
        onReset={noop}
      />
    );
    expect(screen.getByText("contract.pdf")).toBeTruthy();
    expect(screen.getByText(/2\.0 MB/)).toBeTruthy();
    expect(screen.getByText(/5 pages/)).toBeTruthy();
    expect(screen.getByText(/Ready for analysis/)).toBeTruthy();
    expect(screen.getByText("Remove")).toBeTruthy();
  });

  // 9. Shows error message when state is "error"
  it("shows error message when state is 'error'", () => {
    render(
      <DocumentUpload
        isVerified={true}
        state="error"
        error="File size 150.0 MB exceeds the 100 MB limit."
        document={null}
        onFile={noop}
        onReset={noop}
      />
    );
    expect(screen.getByText("Upload Error")).toBeTruthy();
    expect(
      screen.getByText("File size 150.0 MB exceeds the 100 MB limit.")
    ).toBeTruthy();
    expect(screen.getByText("Try Again")).toBeTruthy();
  });

  // 10. Calls onReset when "Remove" is clicked in done state
  it("calls onReset when 'Remove' button is clicked in done state", () => {
    const onReset = vi.fn();
    render(
      <DocumentUpload
        isVerified={true}
        state="done"
        error={null}
        document={mockDocument}
        onFile={noop}
        onReset={onReset}
      />
    );
    fireEvent.click(screen.getByText("Remove"));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  // 11. Calls onReset when "Try Again" is clicked in error state
  it("calls onReset when 'Try Again' button is clicked in error state", () => {
    const onReset = vi.fn();
    render(
      <DocumentUpload
        isVerified={true}
        state="error"
        error="Unsupported file type"
        document={null}
        onFile={noop}
        onReset={onReset}
      />
    );
    fireEvent.click(screen.getByText("Try Again"));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  // 12. Enter key triggers file picker in ready state
  it("triggers file picker when Enter key is pressed in ready state", () => {
    render(
      <DocumentUpload
        isVerified={true}
        state="ready"
        error={null}
        document={null}
        onFile={noop}
        onReset={noop}
      />
    );

    const fileInput = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, "click");

    const dropZone = screen.getByRole("button", {
      name: "Upload contract document",
    });
    fireEvent.keyDown(dropZone, { key: "Enter" });

    // May be called more than once due to JSDOM's native role="button" activation,
    // but the important assertion is that the file picker IS triggered.
    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  // Additional: Space key also triggers file picker
  it("triggers file picker when Space key is pressed in ready state", () => {
    render(
      <DocumentUpload
        isVerified={true}
        state="ready"
        error={null}
        document={null}
        onFile={noop}
        onReset={noop}
      />
    );

    const fileInput = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, "click");

    const dropZone = screen.getByRole("button", {
      name: "Upload contract document",
    });
    fireEvent.keyDown(dropZone, { key: " " });

    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  // Additional: Does not call onFile when drop occurs in disabled state
  it("does not call onFile when a file is dropped while not verified", () => {
    const onFile = vi.fn();
    const testFile = new File(["content"], "test.pdf", {
      type: "application/pdf",
    });

    render(
      <DocumentUpload
        isVerified={false}
        state="disabled"
        error={null}
        document={null}
        onFile={onFile}
        onReset={noop}
      />
    );

    // The disabled state does not attach drop handlers, so onFile should never be called
    const el = screen.getByRole("button", {
      name: "Upload contract document",
    });

    // Attempt to drop — the component doesn't render drop handlers in disabled state
    fireEvent.drop(el, {
      dataTransfer: {
        files: [testFile],
      },
    });

    expect(onFile).not.toHaveBeenCalled();
  });

  // Additional: 1 page uses singular form
  it("shows singular 'page' for single-page document", () => {
    const singlePageDoc: ParsedDocument = {
      ...mockDocument,
      pageCount: 1,
    };
    render(
      <DocumentUpload
        isVerified={true}
        state="done"
        error={null}
        document={singlePageDoc}
        onFile={noop}
        onReset={noop}
      />
    );
    expect(screen.getByText(/1 page/)).toBeTruthy();
    // Should NOT have "pages" (plural)
    expect(screen.queryByText(/1 pages/)).toBeNull();
  });
});
