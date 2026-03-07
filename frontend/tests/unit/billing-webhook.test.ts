// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest"

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockUpsert = vi.fn()
const mockUpdate = vi.fn()

vi.mock("@/lib/supabase/service-role", () => ({
  createSupabaseServiceRoleClient: vi.fn(() => ({
    from: (table: string) => ({
      upsert: (data: unknown, opts: unknown) => {
        mockUpsert({ table, data, opts })
        return mockUpsert()
      },
      update: (data: unknown) => ({
        eq: (col: string, val: string) => {
          mockUpdate({ table, data, col, val })
          return mockUpdate()
        },
      }),
    }),
    auth: {
      admin: {
        listUsers: vi.fn().mockResolvedValue({
          data: { users: [] },
          error: null,
        }),
      },
    },
  })),
}))

const mockConstructWebhookEvent = vi.fn()

vi.mock("@/lib/billing/stripe-client", () => ({
  constructWebhookEvent: (...args: unknown[]) => mockConstructWebhookEvent(...args),
}))

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function callWebhook(body: string, signature?: string) {
  const { POST } = await import("@/app/api/billing/webhook/route")
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (signature) {
    headers["stripe-signature"] = signature
  }
  const request = new Request("http://localhost:3000/api/billing/webhook", {
    method: "POST",
    headers,
    body,
  })
  return POST(request)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/billing/webhook", () => {
  beforeEach(() => {
    mockConstructWebhookEvent.mockReset()
    mockUpsert.mockReset()
    mockUpdate.mockReset()
  })

  it("returns 400 when stripe-signature header is missing", async () => {
    const response = await callWebhook("{}")
    expect(response.status).toBe(400)

    const data = await response.json()
    expect(data.error).toBe("Missing stripe-signature header")
  })

  it("returns 400 when signature verification fails", async () => {
    mockConstructWebhookEvent.mockRejectedValue(new Error("Invalid signature"))

    const response = await callWebhook("{}", "sig_invalid")
    expect(response.status).toBe(400)

    const data = await response.json()
    expect(data.error).toBe("Invalid signature")
  })

  it("upserts user_usage on checkout.session.completed", async () => {
    mockConstructWebhookEvent.mockResolvedValue({
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: "user-42",
          customer: "cus_abc",
          customer_email: "test@example.com",
          metadata: { plan: "unlimited" },
        },
      },
    })
    mockUpsert.mockResolvedValue({ error: null })

    const response = await callWebhook("{}", "sig_valid")
    expect(response.status).toBe(200)

    const data = await response.json()
    expect(data.received).toBe(true)

    // Verify upsert was called with the correct data
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        table: "user_usage",
        data: expect.objectContaining({
          user_id: "user-42",
          subscription_tier: "unlimited",
          stripe_customer_id: "cus_abc",
        }),
      })
    )
  })

  it("downgrades to free tier on customer.subscription.deleted", async () => {
    mockConstructWebhookEvent.mockResolvedValue({
      type: "customer.subscription.deleted",
      data: {
        object: {
          customer: "cus_xyz",
        },
      },
    })
    mockUpdate.mockResolvedValue({ error: null })

    const response = await callWebhook("{}", "sig_valid")
    expect(response.status).toBe(200)

    const data = await response.json()
    expect(data.received).toBe(true)

    // Verify update was called to downgrade to free tier
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        table: "user_usage",
        data: expect.objectContaining({
          subscription_tier: "free",
        }),
        col: "stripe_customer_id",
        val: "cus_xyz",
      })
    )
  })

  it("returns 200 for unknown event types (no-op)", async () => {
    mockConstructWebhookEvent.mockResolvedValue({
      type: "some.unknown.event",
      data: {
        object: {},
      },
    })

    const response = await callWebhook("{}", "sig_valid")
    expect(response.status).toBe(200)

    const data = await response.json()
    expect(data.received).toBe(true)
  })
})
