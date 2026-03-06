// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { AttestationIndicator } from "@/components/attestation-indicator";
import type { AttestationInfo } from "@/lib/types/attestation";

const verifiedAttestation: AttestationInfo = {
  status: "verified",
  teeType: "Intel TDX",
  tcbStatus: "UpToDate",
  modelHashPrefix: "a1b2c3d4",
  verifiedAt: "2025-06-01T12:00:00.000Z",
  policyName: "clearcontract-v1.0",
  error: null,
};

const failedAttestation: AttestationInfo = {
  status: "failed",
  teeType: null,
  tcbStatus: null,
  modelHashPrefix: null,
  verifiedAt: null,
  policyName: null,
  error: "Connection refused",
};

const connectingAttestation: AttestationInfo = {
  status: "connecting",
  teeType: null,
  tcbStatus: null,
  modelHashPrefix: null,
  verifiedAt: null,
  policyName: null,
  error: null,
};

const disconnectedAttestation: AttestationInfo = {
  status: "disconnected",
  teeType: null,
  tcbStatus: null,
  modelHashPrefix: null,
  verifiedAt: null,
  policyName: null,
  error: null,
};

describe("AttestationIndicator", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders spinner when status is 'connecting'", () => {
    const { container } = render(
      <AttestationIndicator attestation={connectingAttestation} />
    );
    expect(screen.getByText("Verifying enclave...")).toBeTruthy();
    // Check for the spinner element (has animate-spin class)
    const spinner = container.querySelector(".animate-spin");
    expect(spinner).toBeTruthy();
  });

  it("renders 'Enclave Verified' with green text when status is 'verified'", () => {
    render(<AttestationIndicator attestation={verifiedAttestation} />);
    const verifiedText = screen.getByText("Enclave Verified");
    expect(verifiedText).toBeTruthy();
    // Parent container should have green text class
    const parent = verifiedText.closest("div");
    expect(parent?.className).toContain("text-green-700");
  });

  it("shows TEE details in the tooltip when verified", () => {
    render(<AttestationIndicator attestation={verifiedAttestation} />);
    expect(screen.getByText("TEE Type:")).toBeTruthy();
    expect(screen.getByText("Intel TDX")).toBeTruthy();
    expect(screen.getByText("TCB Status:")).toBeTruthy();
    expect(screen.getByText("UpToDate")).toBeTruthy();
    expect(screen.getByText("Model Hash:")).toBeTruthy();
    expect(screen.getByText("a1b2c3d4...")).toBeTruthy();
    expect(screen.getByText("Policy:")).toBeTruthy();
    expect(screen.getByText("clearcontract-v1.0")).toBeTruthy();
  });

  it("shows em dash for model hash when modelHashPrefix is null", () => {
    const attestation: AttestationInfo = {
      ...verifiedAttestation,
      modelHashPrefix: null,
    };
    render(<AttestationIndicator attestation={attestation} />);
    // The em dash character for missing model hash
    expect(screen.getByText("\u2014")).toBeTruthy();
  });

  it("shows 'Export Evidence' button when verified", () => {
    render(<AttestationIndicator attestation={verifiedAttestation} />);
    const exportButton = screen.getByText("Export Evidence");
    expect(exportButton).toBeTruthy();
    expect(exportButton.tagName).toBe("BUTTON");
  });

  it("triggers download when 'Export Evidence' button is clicked", () => {
    // Mock URL.createObjectURL, URL.revokeObjectURL, and document.createElement
    const mockUrl = "blob:http://localhost/test-blob";
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => mockUrl);
    URL.revokeObjectURL = vi.fn();

    const mockClick = vi.fn();
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "a") {
        const el = originalCreateElement("a");
        el.click = mockClick;
        return el;
      }
      return originalCreateElement(tag);
    });

    render(<AttestationIndicator attestation={verifiedAttestation} />);
    const exportButton = screen.getByText("Export Evidence");
    fireEvent.click(exportButton);

    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(mockClick).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(mockUrl);

    // Restore
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it("renders red warning with 'Attestation Failed' when status is 'failed'", () => {
    render(<AttestationIndicator attestation={failedAttestation} />);
    const failedText = screen.getByText(
      "Attestation Failed \u2014 Do Not Upload"
    );
    expect(failedText).toBeTruthy();
    const parent = failedText.closest("div");
    expect(parent?.className).toContain("text-red-700");
  });

  it("shows error message when failed", () => {
    render(<AttestationIndicator attestation={failedAttestation} />);
    expect(screen.getByText("(Connection refused)")).toBeTruthy();
  });

  it("shows retry button when onRetry is provided and status is failed", () => {
    const onRetry = vi.fn();
    render(
      <AttestationIndicator
        attestation={failedAttestation}
        onRetry={onRetry}
      />
    );
    const retryButton = screen.getByText("Retry");
    expect(retryButton).toBeTruthy();
    expect(retryButton.tagName).toBe("BUTTON");
  });

  it("does not show retry button when onRetry is not provided", () => {
    render(<AttestationIndicator attestation={failedAttestation} />);
    expect(screen.queryByText("Retry")).toBeNull();
  });

  it("calls onRetry when retry button is clicked", () => {
    const onRetry = vi.fn();
    render(
      <AttestationIndicator
        attestation={failedAttestation}
        onRetry={onRetry}
      />
    );
    fireEvent.click(screen.getByText("Retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("returns null when status is 'disconnected'", () => {
    const { container } = render(
      <AttestationIndicator attestation={disconnectedAttestation} />
    );
    expect(container.innerHTML).toBe("");
  });
});
