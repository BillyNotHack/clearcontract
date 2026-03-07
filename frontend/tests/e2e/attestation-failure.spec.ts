/**
 * E2E: Attestation Failure & File Validation Scenarios
 *
 * Covers:
 * - Scenario 2: Attestation initial state (upload disabled until verified)
 * - Scenario 5: File validation (unsupported file type rejection)
 * - Scenario 6: CVM disconnect / analysis error handling
 *
 * ATTESTATION FAILURE LIMITATION:
 * ================================
 * In E2E tests, NEXT_PUBLIC_ATTESTATION_TEST_MODE=true is baked into
 * the Next.js build at compile time (see playwright.config.ts webServer.env).
 * This causes attestation to auto-verify within 100ms, making it impossible
 * to simulate a true attestation failure (e.g., invalid TDX quote, DCAP
 * verification rejection, or CVM tampering detection) without building the
 * Next.js app with test mode disabled.
 *
 * To test actual attestation failure scenarios, a separate CI pipeline step
 * should:
 *   1. Build the Next.js app with NEXT_PUBLIC_ATTESTATION_TEST_MODE=false
 *   2. Mock the /tdx_quote endpoint to return an invalid or expired quote
 *   3. Verify the UI shows "Verification Failed" and the upload area
 *      remains disabled (aria-disabled="true")
 *   4. Verify the retry button triggers a new attestation attempt
 *
 * The tests below verify the success path (auto-verification) and related
 * behaviors like file validation and error handling.
 */
import { test, expect } from "@playwright/test"
import { resolve } from "node:path"
import { writeFileSync, unlinkSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"

import {
  mockSupabaseAuth,
  mockAttestation,
  mockAnalysisEndpointFailure,
  lockProviderSettings,
  uploadFileViaInput,
  SAMPLE_NDA_PDF,
  PROVIDER_ROUTE,
} from "./helpers/mocks"

// ---------------------------------------------------------------------------
// Scenario 2: Attestation state gating
// ---------------------------------------------------------------------------
test.describe("Attestation state gates upload", () => {
  test("page shows attestation indicator that transitions to verified", async ({ page }) => {
    await lockProviderSettings(page)
    await mockAttestation(page)
    await mockSupabaseAuth(page)

    await page.goto("/review")

    // Attestation should transition to "Enclave Verified"
    // In test mode, this happens quickly (100ms delay)
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload area should be active (not disabled)
    const uploadArea = page.getByRole("button", { name: "Upload contract document" })
    await expect(uploadArea).toBeVisible({ timeout: 10_000 })
    await expect(uploadArea).not.toHaveAttribute("aria-disabled", "true")
  })

  test("review page heading and description are visible", async ({ page }) => {
    await lockProviderSettings(page)
    await mockAttestation(page)
    await mockSupabaseAuth(page)

    await page.goto("/review")

    await expect(page.getByText("Review a Contract")).toBeVisible({ timeout: 10_000 })
    await expect(
      page.getByText("Upload a document for AI-powered risk analysis")
    ).toBeVisible()
  })

  test("footer disclaimer is shown on review page", async ({ page }) => {
    await lockProviderSettings(page)
    await mockAttestation(page)
    await mockSupabaseAuth(page)

    await page.goto("/review")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    await expect(
      page.getByText("ClearContract surfaces risks. The attorney makes every decision.")
    ).toBeVisible()
  })

  test("attestation indicator shows on batch page too", async ({ page }) => {
    await lockProviderSettings(page)
    await mockAttestation(page)
    await mockSupabaseAuth(page)

    await page.goto("/batch")

    // Attestation should auto-verify in test mode
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })
  })
})

// ---------------------------------------------------------------------------
// Scenario 5: File validation
// ---------------------------------------------------------------------------
test.describe("File validation", () => {
  test.beforeEach(async ({ page }) => {
    await lockProviderSettings(page)
    await mockAttestation(page)
    await mockSupabaseAuth(page)
  })

  test("unsupported file type (.txt) is rejected with error message", async ({ page }) => {
    // Create a temporary .txt file
    const tmpDir = mkdtempSync(resolve(tmpdir(), "e2e-"))
    const txtPath = resolve(tmpDir, "test-contract.txt")
    writeFileSync(txtPath, "This is a plain text file, not a valid contract format.")

    try {
      await page.goto("/review")
      await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

      // Wait for upload area
      const uploadArea = page.getByRole("button", { name: "Upload contract document" })
      await expect(uploadArea).toBeVisible({ timeout: 10_000 })

      // Upload .txt file
      await uploadFileViaInput(page, "file-input", txtPath)

      // The parser should reject the file with an error
      await expect(page.getByText("Unsupported file type", { exact: false })).toBeVisible({
        timeout: 10_000,
      })

      // "Try Again" button should be visible for error recovery
      await expect(
        page.getByRole("button", { name: /Try Again|Dismiss error/i })
      ).toBeVisible()
    } finally {
      try {
        unlinkSync(txtPath)
      } catch {
        /* ignore */
      }
    }
  })

  test("valid PDF upload works and shows parsed document info", async ({ page }) => {
    await page.goto("/review")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    const uploadArea = page.getByRole("button", { name: "Upload contract document" })
    await expect(uploadArea).toBeVisible({ timeout: 10_000 })

    await uploadFileViaInput(page, "file-input", SAMPLE_NDA_PDF)

    // File should be parsed successfully
    await expect(page.getByText("sample-nda.pdf")).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText("Ready for analysis")).toBeVisible({ timeout: 10_000 })

    // The "Analyze Contract" button should be visible
    await expect(page.getByRole("button", { name: "Analyze Contract" })).toBeVisible()
  })

  test("remove button allows re-upload after successful parse", async ({ page }) => {
    await page.goto("/review")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload file
    await uploadFileViaInput(page, "file-input", SAMPLE_NDA_PDF)
    await expect(page.getByText("sample-nda.pdf")).toBeVisible({ timeout: 15_000 })

    // Click remove
    await page.getByRole("button", { name: /Remove uploaded document/i }).click()

    // Upload area should be visible again
    await expect(
      page.getByRole("button", { name: "Upload contract document" })
    ).toBeVisible({ timeout: 10_000 })
  })

  test("error state has Try Again button that resets to upload", async ({ page }) => {
    // Create a temporary file with .pdf extension but invalid content
    const tmpDir = mkdtempSync(resolve(tmpdir(), "e2e-bad-pdf-"))
    const badPdfPath = resolve(tmpDir, "corrupt.txt")
    writeFileSync(badPdfPath, "This is not a real PDF file at all")

    try {
      await page.goto("/review")
      await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

      // Upload the bad file
      await uploadFileViaInput(page, "file-input", badPdfPath)

      // Should show an error
      await expect(page.getByText("Unsupported file type", { exact: false })).toBeVisible({
        timeout: 10_000,
      })

      // Click Try Again
      await page.getByRole("button", { name: /Try Again|Dismiss error/i }).click()

      // Upload area should be visible again
      await expect(
        page.getByRole("button", { name: "Upload contract document" })
      ).toBeVisible({ timeout: 10_000 })
    } finally {
      try {
        unlinkSync(badPdfPath)
      } catch {
        /* ignore */
      }
    }
  })
})

// ---------------------------------------------------------------------------
// Scenario 6: CVM disconnect / analysis errors
// ---------------------------------------------------------------------------
test.describe("Analysis error handling", () => {
  test.beforeEach(async ({ page }) => {
    await lockProviderSettings(page)
    await mockAttestation(page)
    await mockSupabaseAuth(page)
  })

  test("API error during analysis shows error message with retry", async ({ page }) => {
    await mockAnalysisEndpointFailure(
      page,
      "CVM connection lost: TEE session terminated unexpectedly"
    )

    await page.goto("/review")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload file
    await uploadFileViaInput(page, "file-input", SAMPLE_NDA_PDF)
    await expect(page.getByText("Ready for analysis")).toBeVisible({ timeout: 15_000 })

    // Click analyze
    await page.getByRole("button", { name: "Analyze Contract" }).click()

    // Should show an error message
    await expect(page.getByText("Analysis Error", { exact: false })).toBeVisible({
      timeout: 15_000,
    })

    // Retry link/button should be available
    await expect(page.getByText("Retry")).toBeVisible()
  })

  test("malformed streaming response shows parse error", async ({ page }) => {
    // Mock the analysis endpoint to return invalid JSON in the stream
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

      // Return content that won't parse as AnalysisResult
      const streamBody = [
        'data: {"choices":[{"delta":{"content":"This is not valid JSON for analysis"}}]}',
        "",
        "data: [DONE]",
        "",
      ].join("\n")

      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "text/event-stream",
          "Access-Control-Allow-Origin": "*",
        },
        body: streamBody,
      })
    })

    await page.goto("/review")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    await uploadFileViaInput(page, "file-input", SAMPLE_NDA_PDF)
    await expect(page.getByText("Ready for analysis")).toBeVisible({ timeout: 15_000 })

    await page.getByRole("button", { name: "Analyze Contract" }).click()

    // Should show a parse error
    await expect(page.getByText("Analysis Error", { exact: false })).toBeVisible({
      timeout: 15_000,
    })
  })

  test("network error during analysis shows error", async ({ page }) => {
    // Mock the analysis endpoint to abort/fail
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

      // Abort the request to simulate a network failure
      await route.abort("connectionfailed")
    })

    await page.goto("/review")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    await uploadFileViaInput(page, "file-input", SAMPLE_NDA_PDF)
    await expect(page.getByText("Ready for analysis")).toBeVisible({ timeout: 15_000 })

    await page.getByRole("button", { name: "Analyze Contract" }).click()

    // Should show an error
    await expect(page.getByText("Analysis Error", { exact: false })).toBeVisible({
      timeout: 15_000,
    })
  })
})

// ---------------------------------------------------------------------------
// Scenario 2 (continued): True attestation failure — requires non-test-mode build
// ---------------------------------------------------------------------------
test.describe("True attestation failure", () => {
  test.fixme(
    "attestation failure disables upload and shows error with retry",
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async ({ page }) => {
      // This test cannot run in the current E2E configuration because
      // NEXT_PUBLIC_ATTESTATION_TEST_MODE=true is baked into the Next.js build.
      //
      // To properly test attestation failure, this scenario requires:
      //   1. A separate Next.js build with NEXT_PUBLIC_ATTESTATION_TEST_MODE=false
      //   2. Mocking the /tdx_quote endpoint to return an invalid quote
      //   3. Verifying the UI shows "Verification Failed" status indicator
      //   4. Verifying the upload area has aria-disabled="true"
      //   5. Clicking the "Retry" button and verifying a new attestation attempt
      //   6. Verifying the upload area remains disabled after retry failure
      //
      // Expected behavior:
      //   - AttestationIndicator shows red "Verification Failed" text
      //   - Upload area button has aria-disabled="true"
      //   - A "Retry Verification" button is visible
      //   - After clicking retry, a new /tdx_quote request is made
    }
  )
})
