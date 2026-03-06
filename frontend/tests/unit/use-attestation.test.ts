// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor, act, cleanup } from "@testing-library/react";

const {
  mockWarmupAtlasConnection,
  mockGetPolicy,
  mockGetAtlasProxyUrl,
  mockDeriveTargetHost,
} = vi.hoisted(() => ({
  mockWarmupAtlasConnection: vi.fn(),
  mockGetPolicy: vi.fn().mockReturnValue({ type: "dstack_tdx" }),
  mockGetAtlasProxyUrl: vi.fn().mockReturnValue("wss://proxy.example.com"),
  mockDeriveTargetHost: vi.fn().mockReturnValue("example.com:443"),
}));

vi.mock("@/lib/atlas-client", () => ({
  warmupAtlasConnection: mockWarmupAtlasConnection,
  getPolicy: mockGetPolicy,
  getAtlasProxyUrl: mockGetAtlasProxyUrl,
  deriveTargetHost: mockDeriveTargetHost,
}));

describe("useAttestation", () => {
  beforeEach(() => {
    mockWarmupAtlasConnection.mockReset();
    mockGetAtlasProxyUrl.mockReset();
    mockGetPolicy.mockReset();
    mockDeriveTargetHost.mockReset();
    mockGetAtlasProxyUrl.mockReturnValue("wss://proxy.example.com");
    mockGetPolicy.mockReturnValue({ type: "dstack_tdx" });
    mockDeriveTargetHost.mockReturnValue("example.com:443");
  });

  afterEach(() => {
    cleanup();
  });

  it("initial state is 'connecting' and isConnecting is true", async () => {
    // Make warmup hang so we can observe the connecting state
    mockWarmupAtlasConnection.mockReturnValue(new Promise(() => {}));

    const { useAttestation } = await import("@/hooks/use-attestation");
    const { result } = renderHook(() => useAttestation());

    expect(result.current.attestation.status).toBe("connecting");
    expect(result.current.isConnecting).toBe(true);
  });

  it("transitions to 'verified' when warmupAtlasConnection succeeds", async () => {
    mockWarmupAtlasConnection.mockResolvedValue({
      trusted: true,
      teeType: "Intel TDX",
      tcbStatus: "UpToDate",
    });

    // Ensure mock module is resolved before the hook's dynamic import
    await import("@/lib/atlas-client");

    const { useAttestation } = await import("@/hooks/use-attestation");
    const { result } = renderHook(() => useAttestation());

    await waitFor(() => {
      expect(result.current.attestation.status).toBe("verified");
    });

    expect(result.current.isVerified).toBe(true);
    expect(result.current.attestation.teeType).toBe("Intel TDX");
    expect(result.current.attestation.tcbStatus).toBe("UpToDate");
  });

  it("transitions to 'failed' when warmupAtlasConnection rejects", async () => {
    mockWarmupAtlasConnection.mockRejectedValue(
      new Error("Connection refused")
    );

    const { useAttestation } = await import("@/hooks/use-attestation");
    const { result } = renderHook(() => useAttestation());

    await waitFor(() => {
      expect(result.current.attestation.status).toBe("failed");
    });

    expect(result.current.isFailed).toBe(true);
  });

  it("retry re-initiates the flow", async () => {
    mockWarmupAtlasConnection.mockRejectedValueOnce(
      new Error("Connection refused")
    );

    const { useAttestation } = await import("@/hooks/use-attestation");
    const { result } = renderHook(() => useAttestation());

    // Wait for initial failure
    await waitFor(() => {
      expect(result.current.attestation.status).toBe("failed");
    });

    // Now set up success for retry
    mockWarmupAtlasConnection.mockResolvedValue({
      trusted: true,
      teeType: "Intel TDX",
      tcbStatus: "UpToDate",
    });

    // Trigger retry
    await act(async () => {
      await result.current.retry();
    });

    await waitFor(() => {
      expect(result.current.attestation.status).toBe("verified");
    });

    expect(result.current.isVerified).toBe(true);
  });

  it("sets error message from caught error", async () => {
    mockWarmupAtlasConnection.mockRejectedValue(
      new Error("TDX quote verification failed")
    );

    const { useAttestation } = await import("@/hooks/use-attestation");
    const { result } = renderHook(() => useAttestation());

    await waitFor(() => {
      expect(result.current.attestation.status).toBe("failed");
    });

    expect(result.current.attestation.error).toBe(
      "TDX quote verification failed"
    );
  });
});
