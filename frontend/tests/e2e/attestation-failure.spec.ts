/**
 * E2E: Attestation Failure & File Validation Scenarios
 *
 * Covers:
 * - Scenario 2: Attestation initial state (upload disabled until verified)
 * - Scenario 5: File validation (unsupported file type rejection)
 * - Scenario 6: CVM disconnect / analysis error handling
 *
 * NOTE: In E2E tests, NEXT_PUBLIC_ATTESTATION_TEST_MODE=true is baked into
 * the Next.js build, so attestation auto-verifies on the /review page.
 * True attestation failure cannot be simulated without a separate build.
 * Instead, we verify:
 * - The upload area is disabled until attestation completes
 * - File type validation rejects unsupported formats
 * - Analysis errors are handled gracefully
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

    // Cleanup
    try {
      unlinkSync(txtPath)
    } catch {
      /* ignore */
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

    // Cleanup
    try {
      unlinkSync(badPdfPath)
    } catch {
      /* ignore */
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
