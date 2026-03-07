// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest"

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockGetUser = vi.fn()
const mockFromSelect = vi.fn()

vi.mock("@/lib/supabase/route-handler", () => ({
  createSupabaseRouteHandlerClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: () => mockGetUser(),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => mockFromSelect(),
        }),
      }),
    }),
  }),
}))

const mockCreateCheckoutSession = vi.fn()

vi.mock("@/lib/billing/stripe-client", () => ({
  createCheckoutSession: (...args: unknown[]) => mockCreateCheckoutSession(...args),
}))

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/billing", () => {
  beforeEach(() => {
    mockGetUser.mockReset()
    mockFromSelect.mockReset()
    mockCreateCheckoutSession.mockReset()
  })

  async function callBillingRoute(body: unknown) {
    const { POST } = await import("@/app/api/billing/route")
    const request = new Request("http://localhost:3000/api/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    return POST(request)
  }

  it("returns 401 when user is not authenticated", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: "Not authenticated" },
    })

    const response = await callBillingRoute({ plan: "per_doc" })
    expect(response.status).toBe(401)

    const data = await response.json()
    expect(data.error).toBe("Authentication required")
  })

  it("returns 400 for invalid plan", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "test@example.com" } },
      error: null,
    })

    const response = await callBillingRoute({ plan: "invalid_plan" })
    expect(response.status).toBe(400)

    const data = await response.json()
    expect(data.error).toContain("Invalid plan")
  })

  it("returns 400 when plan is missing", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "test@example.com" } },
      error: null,
    })

    const response = await callBillingRoute({})
    expect(response.status).toBe(400)
  })

  it("creates checkout session for valid per_doc plan", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "test@example.com" } },
      error: null,
    })
    mockFromSelect.mockResolvedValue({
      data: { stripe_customer_id: "cus_123" },
      error: null,
    })
    mockCreateCheckoutSession.mockResolvedValue({
      sessionId: "cs_test_123",
      url: "https://checkout.stripe.com/session/cs_test_123",
    })

    const response = await callBillingRoute({ plan: "per_doc" })
    expect(response.status).toBe(200)

    const data = await response.json()
    expect(data.url).toBe("https://checkout.stripe.com/session/cs_test_123")

    // Verify the checkout was called with existing customer ID and user ID
    expect(mockCreateCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: "cus_123",
        customerEmail: "test@example.com",
        userId: "user-1",
        plan: "per_doc",
      })
    )
  })

  it("creates checkout session for unlimited plan with no prior customer", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-2", email: "new@example.com" } },
      error: null,
    })
    mockFromSelect.mockResolvedValue({
      data: null,
      error: { code: "PGRST116" },
    })
    mockCreateCheckoutSession.mockResolvedValue({
      sessionId: "cs_test_456",
      url: "https://checkout.stripe.com/session/cs_test_456",
    })

    const response = await callBillingRoute({ plan: "unlimited" })
    expect(response.status).toBe(200)

    expect(mockCreateCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: null,
        customerEmail: "new@example.com",
        userId: "user-2",
        plan: "unlimited",
      })
    )
  })

  it("returns 500 when checkout session creation fails", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "test@example.com" } },
      error: null,
    })
    mockFromSelect.mockResolvedValue({ data: null, error: null })
    mockCreateCheckoutSession.mockRejectedValue(new Error("Stripe API down"))

    const response = await callBillingRoute({ plan: "per_doc" })
    expect(response.status).toBe(500)

    const data = await response.json()
    expect(data.error).toContain("Failed to create checkout session")
  })
})
