/**
 * Shared E2E test mocks and helpers.
 *
 * Provides reusable route-mock setup functions that match
 * the patterns established in secure-chat.spec.ts.
 */
import type { Page } from "@playwright/test"
import { resolve } from "node:path"

// ---------------------------------------------------------------------------
// Paths to fixture files
// ---------------------------------------------------------------------------
export const FIXTURES_DIR = resolve(__dirname, "../../fixtures")
export const SAMPLE_NDA_PDF = resolve(FIXTURES_DIR, "sample-nda.pdf")
export const SAMPLE_LEASE_DOCX = resolve(FIXTURES_DIR, "sample-lease.docx")
export const SAMPLE_SERVICE_PDF = resolve(FIXTURES_DIR, "sample-service-agreement.pdf")

// ---------------------------------------------------------------------------
// Route patterns
// ---------------------------------------------------------------------------
export const PROVIDER_ROUTE = /\/v1\/chat\/completions/
export const ATTESTATION_ROUTE = "**/tdx_quote"
export const SUPABASE_AUTH_ROUTE = "**/auth/v1/user"
export const SUPABASE_USAGE_ROUTE = "**/rest/v1/user_usage**"

// ---------------------------------------------------------------------------
// Mock analysis result matching the AnalysisResult type
// ---------------------------------------------------------------------------
export const MOCK_ANALYSIS_RESULT = {
  documentType: "nda",
  overallRisk: "HIGH",
  clauses: [
    {
      id: "clause-1",
      name: "Confidentiality Definition",
      section: "Section 1(a)",
      originalText:
        "Confidential Information means any and all information disclosed by either party, including but not limited to trade secrets, business plans, financial data.",
      category: "confidentiality",
      riskLevel: "HIGH",
      explanation:
        "The definition is overly broad and could include publicly available information.",
      impact: "May unintentionally restrict use of information already known to the Receiving Party.",
      benchmark: "Market standard includes carve-outs for publicly available information.",
      redline: {
        suggestedText:
          "Confidential Information means proprietary information disclosed by either party that is marked as confidential, excluding information that is publicly available, independently developed, or already known to the Receiving Party.",
        rationale:
          "Adds standard carve-outs for publicly available and independently developed information.",
        negotiationNote:
          "Carve-outs for publicly available information are universally accepted.",
      },
    },
    {
      id: "clause-2",
      name: "Non-Compete Obligation",
      section: "Section 2(a)",
      originalText:
        "The Receiving Party agrees not to directly or indirectly compete with the Disclosing Party for a period of five (5) years.",
      category: "non_compete",
      riskLevel: "CRITICAL",
      explanation:
        "Five-year non-compete with unlimited geographic scope is extremely aggressive and likely unenforceable in many jurisdictions.",
      impact:
        "Could prevent the Receiving Party from operating in their entire industry for 5 years.",
      benchmark: "Market standard is 1-2 years with geographic limitations.",
      redline: {
        suggestedText:
          "The Receiving Party agrees not to directly compete with the Disclosing Party for a period of one (1) year following termination, within a 50-mile radius of the Disclosing Party's principal place of business.",
        rationale:
          "Reduces duration to market-standard 1 year and adds reasonable geographic limitation.",
        negotiationNote:
          "Counterparty likely to accept 1-2 year reduction; geographic limitation may require negotiation.",
      },
    },
    {
      id: "clause-3",
      name: "Indemnification",
      section: "Section 3(a)",
      originalText:
        "The Receiving Party shall indemnify the Disclosing Party from any and all claims, including unlimited consequential damages.",
      category: "indemnification",
      riskLevel: "HIGH",
      explanation:
        "Unlimited consequential damages exposure creates significant financial risk.",
      impact: "Receiving Party faces potentially unlimited financial liability.",
      benchmark:
        "Market standard caps consequential damages or excludes them entirely.",
      redline: {
        suggestedText:
          "The Receiving Party shall indemnify the Disclosing Party from direct damages arising from breach, capped at the total fees paid under this Agreement. Consequential damages are excluded.",
        rationale: "Adds a damages cap and excludes consequential damages per market standard.",
        negotiationNote:
          "Damages cap amount is typically negotiable; exclusion of consequential damages is standard.",
      },
    },
    {
      id: "clause-4",
      name: "Term and Termination",
      section: "Section 4(a)",
      originalText:
        "This Agreement shall remain in effect for a period of two (2) years and shall automatically renew.",
      category: "term",
      riskLevel: "CRITICAL",
      explanation:
        "Automatic renewal without termination right is highly unfavorable and traps parties indefinitely.",
      impact: "Parties bound for perpetual two-year periods with no exit mechanism.",
      benchmark: "Market standard ranges from 1-3 years with 30-day termination notice.",
      redline: {
        suggestedText:
          "This Agreement shall remain in effect for a period of two (2) years and shall automatically renew for successive one-year periods unless terminated by either party with thirty (30) days written notice.",
        rationale: "Adds standard termination notice provision to prevent indefinite lock-in.",
        negotiationNote:
          "Adding a termination notice clause is universally accepted and expected.",
      },
    },
  ],
  summary:
    "This NDA contains several provisions that deviate from market standards. The non-compete clause (Section 2(a)) is the highest risk item with a 5-year duration and unlimited geographic scope. The indemnification clause exposes the Receiving Party to unlimited consequential damages. Immediate attention is recommended for these two clauses before execution.",
  analyzedAt: "2025-01-15T10:30:00Z",
}

// ---------------------------------------------------------------------------
// Helper: build SSE streaming body for an analysis response
// ---------------------------------------------------------------------------
export function buildAnalysisStreamBody(result: object = MOCK_ANALYSIS_RESULT): string {
  const json = JSON.stringify(result)
  // Split the JSON into chunks to simulate realistic streaming
  const chunkSize = 200
  const chunks: string[] = []
  for (let i = 0; i < json.length; i += chunkSize) {
    const piece = json.slice(i, i + chunkSize)
    chunks.push(`data: {"choices":[{"delta":{"content":${JSON.stringify(piece)}}}]}\n\n`)
  }
  chunks.push("data: [DONE]\n\n")
  return chunks.join("")
}

// ---------------------------------------------------------------------------
// Helper: mock the Supabase auth and usage endpoints
// ---------------------------------------------------------------------------
export async function mockSupabaseAuth(page: Page): Promise<void> {
  // Intercept ALL requests to the dummy Supabase domain to prevent real network calls
  await page.route("**/dummy.supabase.co/**", async (route) => {
    const url = route.request().url()
    const method = route.request().method()

    // Handle CORS preflight
    if (method === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "*",
          "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        },
      })
      return
    }

    // /auth/v1/user -> return a valid user
    if (url.includes("/auth/v1/user")) {
      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({
          id: "e2e-test-user-id",
          aud: "authenticated",
          role: "authenticated",
          email: "e2e@test.example",
          email_confirmed_at: "2025-01-01T00:00:00Z",
          phone: "",
          confirmed_at: "2025-01-01T00:00:00Z",
          last_sign_in_at: "2025-01-15T10:00:00Z",
          app_metadata: { provider: "email", providers: ["email"] },
          user_metadata: {},
          identities: [],
          created_at: "2025-01-01T00:00:00Z",
          updated_at: "2025-01-15T10:00:00Z",
        }),
      })
      return
    }

    // /auth/v1/token -> return a valid session
    if (url.includes("/auth/v1/token")) {
      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({
          access_token: "e2e-test-access-token",
          token_type: "bearer",
          expires_in: 3600,
          refresh_token: "e2e-test-refresh-token",
          user: {
            id: "e2e-test-user-id",
            aud: "authenticated",
            role: "authenticated",
            email: "e2e@test.example",
          },
        }),
      })
      return
    }

    // /rest/v1/user_usage -> free tier, 0 documents
    if (url.includes("/rest/v1/user_usage")) {
      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({
          user_id: "e2e-test-user-id",
          documents_processed: 0,
          subscription_tier: "free",
          stripe_customer_id: null,
          created_at: "2025-01-01T00:00:00Z",
          updated_at: "2025-01-01T00:00:00Z",
        }),
      })
      return
    }

    // For any other Supabase API calls, return a generic success
    await route.fulfill({
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify({}),
    })
  })

  // Set Supabase auth session cookies so the client thinks user is logged in.
  // The @supabase/ssr createBrowserClient reads session from cookies.
  // Cookie name pattern: sb-<project-ref>-auth-token (chunked for large tokens).
  // For dummy.supabase.co, the project ref is "dummy".
  const sessionData = JSON.stringify({
    access_token: "e2e-test-access-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "e2e-test-refresh-token",
    user: {
      id: "e2e-test-user-id",
      aud: "authenticated",
      role: "authenticated",
      email: "e2e@test.example",
      email_confirmed_at: "2025-01-01T00:00:00Z",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
      identities: [],
      created_at: "2025-01-01T00:00:00Z",
      updated_at: "2025-01-15T10:00:00Z",
    },
  })

  // The supabase SSR client uses chunked cookies. For the browser client,
  // it typically stores the whole session as base64 in a single cookie,
  // or uses the localStorage-based storage adapter.
  // Set cookie on the test domain
  await page.context().addCookies([
    {
      name: "sb-dummy-auth-token",
      value: encodeURIComponent(sessionData),
      domain: "127.0.0.1",
      path: "/",
      httpOnly: false,
      secure: false,
      sameSite: "Lax",
    },
    // The new @supabase/ssr chunked format
    {
      name: "sb-dummy-auth-token.0",
      value: encodeURIComponent(sessionData),
      domain: "127.0.0.1",
      path: "/",
      httpOnly: false,
      secure: false,
      sameSite: "Lax",
    },
  ])

  // Also set in localStorage as a fallback
  await page.addInitScript((session: string) => {
    try {
      window.localStorage.setItem("sb-dummy-auth-token", session)
    } catch {
      // ignore
    }
  }, sessionData)
}

// ---------------------------------------------------------------------------
// Helper: mock attestation (already verified in test mode, but also mock
// the route in case the app makes direct attestation requests)
// ---------------------------------------------------------------------------
export async function mockAttestation(page: Page): Promise<void> {
  await page.route(ATTESTATION_ROUTE, async (route) => {
    const payload = (route.request().postDataJSON() ?? {}) as { report_data?: string }
    const reportData =
      typeof payload.report_data === "string" ? payload.report_data : "0x" + "ab".repeat(16)

    await route.fulfill({
      status: 200,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        success: true,
        quote_type: "tdx.quote.v1",
        timestamp: new Date().toISOString(),
        report_data: reportData,
        quote: {
          quote: "0x" + "11".repeat(64),
          report_data: reportData,
          event_log: JSON.stringify([
            { event: "system-preparing", digest: "0f".repeat(12) },
            { event: "app-id", digest: "1a".repeat(12) },
            { event: "system-ready", digest: "2b".repeat(12) },
          ]),
        },
      }),
    })
  })
}

// ---------------------------------------------------------------------------
// Helper: mock the LLM streaming endpoint for analysis
// ---------------------------------------------------------------------------
export async function mockAnalysisEndpoint(
  page: Page,
  result: object = MOCK_ANALYSIS_RESULT
): Promise<{ getRequestCount: () => number }> {
  let requestCount = 0

  await page.route(PROVIDER_ROUTE, async (route) => {
    const method = route.request().method()

    if (method === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
        },
      })
      return
    }

    requestCount++

    await route.fulfill({
      status: 200,
      headers: {
        "Content-Type": "text/event-stream",
        "Access-Control-Allow-Origin": "*",
      },
      body: buildAnalysisStreamBody(result),
    })
  })

  return { getRequestCount: () => requestCount }
}

// ---------------------------------------------------------------------------
// Helper: mock the LLM endpoint to fail
// ---------------------------------------------------------------------------
export async function mockAnalysisEndpointFailure(page: Page, errorMessage: string): Promise<void> {
  await page.route(PROVIDER_ROUTE, async (route) => {
    const method = route.request().method()

    if (method === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
        },
      })
      return
    }

    await route.fulfill({
      status: 500,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify({ error: { message: errorMessage } }),
    })
  })
}

// ---------------------------------------------------------------------------
// Helper: set up localStorage to lock provider settings (from secure-chat pattern)
// ---------------------------------------------------------------------------
export async function lockProviderSettings(page: Page): Promise<void> {
  await page.addInitScript((providerBase) => {
    const key = "confidential-provider-settings-v1"
    const lockedValue = JSON.stringify({ baseUrl: providerBase })
    const originalSetItem = window.localStorage.setItem.bind(window.localStorage)
    window.localStorage.setItem(key, lockedValue)
    window.localStorage.setItem = (name: string, value: string) => {
      if (name === key) {
        return originalSetItem(name, lockedValue)
      }
      return originalSetItem(name, value)
    }
  }, "https://e2e-provider.test")
}

// ---------------------------------------------------------------------------
// Helper: upload a file via the file input
// ---------------------------------------------------------------------------
export async function uploadFileViaInput(
  page: Page,
  testId: string,
  filePath: string
): Promise<void> {
  const fileInput = page.locator(`[data-testid="${testId}"]`)
  await fileInput.setInputFiles(filePath)
}
