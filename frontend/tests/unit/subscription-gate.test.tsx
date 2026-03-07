// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest"
import React from "react"
import { cleanup, render, screen } from "@testing-library/react"

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockUseSubscription = vi.fn()

vi.mock("@/hooks/use-subscription", () => ({
  useSubscription: () => mockUseSubscription(),
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: vi.fn(),
    push: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
}))

// Mock next/link to render a plain <a>
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) =>
    React.createElement("a", { href }, children),
}))

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("SubscriptionGate", () => {
  beforeEach(() => {
    mockUseSubscription.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it("shows loading state while subscription data loads", async () => {
    mockUseSubscription.mockReturnValue({
      tier: "free",
      documentsProcessed: 0,
      documentsRemaining: 3,
      canProcess: true,
      isLoading: true,
      error: null,
    })

    const { SubscriptionGate } = await import(
      "@/components/subscription-gate"
    )

    render(
      <SubscriptionGate>
        <div>Child content</div>
      </SubscriptionGate>
    )

    expect(screen.getByText("Checking subscription...")).toBeTruthy()
    expect(screen.queryByText("Child content")).toBeNull()
  })

  it("shows error when subscription fetch fails", async () => {
    mockUseSubscription.mockReturnValue({
      tier: "free",
      documentsProcessed: 0,
      documentsRemaining: 3,
      canProcess: true,
      isLoading: false,
      error: "Something went wrong",
    })

    const { SubscriptionGate } = await import(
      "@/components/subscription-gate"
    )

    render(
      <SubscriptionGate>
        <div>Child content</div>
      </SubscriptionGate>
    )

    expect(screen.getByText("Something went wrong")).toBeTruthy()
    expect(screen.queryByText("Child content")).toBeNull()
  })

  it("renders children and usage counter when user can process (free tier)", async () => {
    mockUseSubscription.mockReturnValue({
      tier: "free",
      documentsProcessed: 1,
      documentsRemaining: 2,
      canProcess: true,
      isLoading: false,
      error: null,
    })

    const { SubscriptionGate } = await import(
      "@/components/subscription-gate"
    )

    render(
      <SubscriptionGate>
        <div>Child content</div>
      </SubscriptionGate>
    )

    expect(screen.getByText("Child content")).toBeTruthy()
    expect(screen.getByText(/1/)).toBeTruthy()
    expect(screen.getByText(/3/)).toBeTruthy()
  })

  it("shows upgrade prompt when free tier limit is reached", async () => {
    mockUseSubscription.mockReturnValue({
      tier: "free",
      documentsProcessed: 3,
      documentsRemaining: 0,
      canProcess: false,
      isLoading: false,
      error: null,
    })

    const { SubscriptionGate } = await import(
      "@/components/subscription-gate"
    )

    render(
      <SubscriptionGate>
        <div>Child content</div>
      </SubscriptionGate>
    )

    expect(screen.queryByText("Child content")).toBeNull()
    expect(screen.getByText("Free trial limit reached")).toBeTruthy()
    expect(screen.getByText(/Upgrade to Per-Document/)).toBeTruthy()
    expect(screen.getByText(/Upgrade to Unlimited/)).toBeTruthy()
  })

  it("renders children without usage counter for unlimited tier", async () => {
    mockUseSubscription.mockReturnValue({
      tier: "unlimited",
      documentsProcessed: 50,
      documentsRemaining: Infinity,
      canProcess: true,
      isLoading: false,
      error: null,
    })

    const { SubscriptionGate } = await import(
      "@/components/subscription-gate"
    )

    render(
      <SubscriptionGate>
        <div>Child content</div>
      </SubscriptionGate>
    )

    expect(screen.getByText("Child content")).toBeTruthy()
    // Should not show usage counter for unlimited
    expect(screen.queryByText(/free documents used/)).toBeNull()
  })

  it("renders children without usage counter for per_doc tier", async () => {
    mockUseSubscription.mockReturnValue({
      tier: "per_doc",
      documentsProcessed: 10,
      documentsRemaining: Infinity,
      canProcess: true,
      isLoading: false,
      error: null,
    })

    const { SubscriptionGate } = await import(
      "@/components/subscription-gate"
    )

    render(
      <SubscriptionGate>
        <div>Child content</div>
      </SubscriptionGate>
    )

    expect(screen.getByText("Child content")).toBeTruthy()
    expect(screen.queryByText(/free documents used/)).toBeNull()
  })

  it("shows upgrade link when user is on last free document", async () => {
    mockUseSubscription.mockReturnValue({
      tier: "free",
      documentsProcessed: 2,
      documentsRemaining: 1,
      canProcess: true,
      isLoading: false,
      error: null,
    })

    const { SubscriptionGate } = await import(
      "@/components/subscription-gate"
    )

    render(
      <SubscriptionGate>
        <div>Child content</div>
      </SubscriptionGate>
    )

    // When on last doc (2 of 3 used), show "Upgrade" link
    const upgradeLink = screen.getByText("Upgrade")
    expect(upgradeLink).toBeTruthy()
    expect(upgradeLink.getAttribute("href")).toBe("/settings")
  })
})
