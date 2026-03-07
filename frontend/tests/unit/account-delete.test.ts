// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest"

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockGetUser = vi.fn()
const mockSignOut = vi.fn()
const mockServiceSelect = vi.fn()
const mockServiceDelete = vi.fn()
const mockDeleteUser = vi.fn()
const mockArchiveStripeCustomer = vi.fn()

vi.mock("@/lib/supabase/route-handler", () => ({
  createSupabaseRouteHandlerClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: () => mockGetUser(),
      signOut: () => mockSignOut(),
    },
  }),
}))

vi.mock("@/lib/supabase/service-role", () => ({
  createSupabaseServiceRoleClient: vi.fn(() => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => mockServiceSelect(),
        }),
      }),
      delete: () => ({
        eq: () => mockServiceDelete(),
      }),
    }),
    auth: {
      admin: {
        deleteUser: (id: string) => mockDeleteUser(id),
      },
    },
  })),
}))

vi.mock("@/lib/billing/stripe-client", () => ({
  archiveStripeCustomer: (...args: unknown[]) => mockArchiveStripeCustomer(...args),
}))

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function callDeleteAccount() {
  const { POST } = await import("@/app/api/account/delete/route")
  const request = new Request("http://localhost:3000/api/account/delete", {
    method: "POST",
  })
  return POST(request)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/account/delete", () => {
  beforeEach(() => {
    mockGetUser.mockReset()
    mockSignOut.mockReset()
    mockServiceSelect.mockReset()
    mockServiceDelete.mockReset()
    mockDeleteUser.mockReset()
    mockArchiveStripeCustomer.mockReset()
  })

  it("returns 401 when user is not authenticated", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: "Not authenticated" },
    })

    const response = await callDeleteAccount()
    expect(response.status).toBe(401)

    const data = await response.json()
    expect(data.error).toBe("Authentication required")
  })

  it("successfully deletes account and cleans up all records", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-99" } },
      error: null,
    })
    mockServiceSelect.mockResolvedValue({
      data: { stripe_customer_id: "cus_stripe_99" },
      error: null,
    })
    mockArchiveStripeCustomer.mockResolvedValue(undefined)
    mockServiceDelete.mockResolvedValue({ error: null })
    mockDeleteUser.mockResolvedValue({ error: null })
    mockSignOut.mockResolvedValue({ error: null })

    const response = await callDeleteAccount()
    expect(response.status).toBe(200)

    const data = await response.json()
    expect(data.success).toBe(true)

    // Verify Stripe customer was archived
    expect(mockArchiveStripeCustomer).toHaveBeenCalledWith("cus_stripe_99")

    // Verify user_usage was deleted
    expect(mockServiceDelete).toHaveBeenCalled()

    // Verify auth user was deleted
    expect(mockDeleteUser).toHaveBeenCalledWith("user-99")

    // Verify sign out was called
    expect(mockSignOut).toHaveBeenCalled()
  })

  it("succeeds even when user has no Stripe customer", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-100" } },
      error: null,
    })
    mockServiceSelect.mockResolvedValue({
      data: null,
      error: { code: "PGRST116" },
    })
    mockServiceDelete.mockResolvedValue({ error: null })
    mockDeleteUser.mockResolvedValue({ error: null })
    mockSignOut.mockResolvedValue({ error: null })

    const response = await callDeleteAccount()
    expect(response.status).toBe(200)

    // Stripe archive should not be called
    expect(mockArchiveStripeCustomer).not.toHaveBeenCalled()
  })

  it("returns 500 when auth user deletion fails", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-101" } },
      error: null,
    })
    mockServiceSelect.mockResolvedValue({
      data: null,
      error: null,
    })
    mockServiceDelete.mockResolvedValue({ error: null })
    mockDeleteUser.mockResolvedValue({ error: { message: "Admin API error" } })

    const response = await callDeleteAccount()
    expect(response.status).toBe(500)

    const data = await response.json()
    expect(data.error).toContain("Failed to delete account")
  })
})
