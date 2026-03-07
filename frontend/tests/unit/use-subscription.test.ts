// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest"
import { renderHook, act, cleanup, waitFor } from "@testing-library/react"

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockRouterReplace = vi.fn()

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockRouterReplace,
    push: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
}))

const mockGetUser = vi.fn()
const mockOnAuthStateChange = vi.fn()
const mockFrom = vi.fn()

vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getUser: mockGetUser,
      onAuthStateChange: mockOnAuthStateChange,
    },
    from: mockFrom,
  }),
}))

vi.mock("@/lib/supabase/errors", () => ({
  isAuthSessionMissingError: (err: unknown) => {
    if (typeof err === "object" && err !== null && "message" in err) {
      return (err as { message: string }).message.includes("Auth session missing")
    }
    return false
  },
}))

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setupAuthenticatedUser() {
  mockGetUser.mockResolvedValue({
    data: { user: { id: "user-123", email: "test@example.com" } },
    error: null,
  })
}

function setupUsageData(tier: string, processed: number) {
  mockFrom.mockReturnValue({
    select: () => ({
      eq: () => ({
        single: () =>
          Promise.resolve({
            data: { subscription_tier: tier, documents_processed: processed },
            error: null,
          }),
      }),
    }),
  })
}

function setupNoUsageData() {
  mockFrom.mockReturnValue({
    select: () => ({
      eq: () => ({
        single: () =>
          Promise.resolve({
            data: null,
            error: { code: "PGRST116", message: "no rows" },
          }),
      }),
    }),
  })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("useSubscription", () => {
  beforeEach(() => {
    mockRouterReplace.mockReset()
    mockGetUser.mockReset()
    mockOnAuthStateChange.mockReset()
    mockFrom.mockReset()

    // Default: no-op auth listener
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    })

    // Mock window.location.pathname for redirect URL
    Object.defineProperty(window, "location", {
      value: { pathname: "/review" },
      writable: true,
    })
  })

  afterEach(() => {
    cleanup()
  })

  it("returns loading state initially", async () => {
    setupAuthenticatedUser()
    setupNoUsageData()

    const { useSubscription } = await import("@/hooks/use-subscription")
    const { result } = renderHook(() => useSubscription())

    // isLoading should be true before fetch resolves
    expect(result.current.isLoading).toBe(true)
  })

  it("returns free tier with 0 docs when user has no usage record", async () => {
    setupAuthenticatedUser()
    setupNoUsageData()

    const { useSubscription } = await import("@/hooks/use-subscription")
    const { result } = renderHook(() => useSubscription())

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.tier).toBe("free")
    expect(result.current.documentsProcessed).toBe(0)
    expect(result.current.documentsRemaining).toBe(3)
    expect(result.current.canProcess).toBe(true)
  })

  it("returns correct data for free tier with usage", async () => {
    setupAuthenticatedUser()
    setupUsageData("free", 2)

    const { useSubscription } = await import("@/hooks/use-subscription")
    const { result } = renderHook(() => useSubscription())

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.tier).toBe("free")
    expect(result.current.documentsProcessed).toBe(2)
    expect(result.current.documentsRemaining).toBe(1)
    expect(result.current.canProcess).toBe(true)
  })

  it("returns canProcess=false when free tier limit reached", async () => {
    setupAuthenticatedUser()
    setupUsageData("free", 3)

    const { useSubscription } = await import("@/hooks/use-subscription")
    const { result } = renderHook(() => useSubscription())

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.tier).toBe("free")
    expect(result.current.canProcess).toBe(false)
    expect(result.current.documentsRemaining).toBe(0)
  })

  it("unlimited tier always allows processing", async () => {
    setupAuthenticatedUser()
    setupUsageData("unlimited", 100)

    const { useSubscription } = await import("@/hooks/use-subscription")
    const { result } = renderHook(() => useSubscription())

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.tier).toBe("unlimited")
    expect(result.current.canProcess).toBe(true)
    expect(result.current.documentsRemaining).toBe(Infinity)
  })

  it("per_doc tier always allows processing", async () => {
    setupAuthenticatedUser()
    setupUsageData("per_doc", 50)

    const { useSubscription } = await import("@/hooks/use-subscription")
    const { result } = renderHook(() => useSubscription())

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.tier).toBe("per_doc")
    expect(result.current.canProcess).toBe(true)
    expect(result.current.documentsRemaining).toBe(Infinity)
  })

  it("redirects to sign-in when auth session is missing", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: "Auth session missing", status: 401 },
    })

    const { useSubscription } = await import("@/hooks/use-subscription")
    renderHook(() => useSubscription())

    await waitFor(() => {
      expect(mockRouterReplace).toHaveBeenCalledWith(
        "/sign-in?auth=required&redirect=%2Freview"
      )
    })
  })

  it("redirects to sign-in when no user is returned", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: null,
    })

    const { useSubscription } = await import("@/hooks/use-subscription")
    renderHook(() => useSubscription())

    await waitFor(() => {
      expect(mockRouterReplace).toHaveBeenCalledWith(
        "/sign-in?auth=required&redirect=%2Freview"
      )
    })
  })

  it("sets error when usage fetch fails unexpectedly", async () => {
    setupAuthenticatedUser()
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          single: () =>
            Promise.resolve({
              data: null,
              error: { code: "INTERNAL", message: "Database connection failed" },
            }),
        }),
      }),
    })

    const { useSubscription } = await import("@/hooks/use-subscription")
    const { result } = renderHook(() => useSubscription())

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.error).toBeTruthy()
  })
})
