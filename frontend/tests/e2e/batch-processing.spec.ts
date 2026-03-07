/**
 * E2E: Batch Processing
 *
 * Covers:
 * - Scenario 4: Upload multiple files, verify queue, sequential processing
 */
import { test, expect } from "@playwright/test"

import {
  mockSupabaseAuth,
  mockAttestation,
  mockAnalysisEndpoint,
  lockProviderSettings,
  uploadFileViaInput,
  SAMPLE_NDA_PDF,
  SAMPLE_LEASE_DOCX,
  MOCK_ANALYSIS_RESULT,
} from "./helpers/mocks"

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------
test.beforeEach(async ({ page }) => {
  await lockProviderSettings(page)
  await mockAttestation(page)
  await mockSupabaseAuth(page)
})

// ---------------------------------------------------------------------------
// Scenario 4: Batch processing
// ---------------------------------------------------------------------------
test.describe("Batch processing", () => {
  test("upload multiple files and verify queue display", async ({ page }) => {
    await page.goto("/batch")

    // Wait for attestation
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Wait for the batch upload area
    const uploadArea = page.getByRole("button", {
      name: "Upload multiple contract documents",
    })
    await expect(uploadArea).toBeVisible({ timeout: 10_000 })
    await expect(uploadArea).not.toHaveAttribute("aria-disabled", "true")

    // Upload multiple files via the batch file input
    const fileInput = page.locator('[data-testid="batch-file-input"]')
    await fileInput.setInputFiles([SAMPLE_NDA_PDF, SAMPLE_LEASE_DOCX])

    // Queue should show both files
    const queue = page.getByRole("list", { name: "Processing queue" })
    await expect(queue).toBeVisible({ timeout: 10_000 })

    // Each item should be visible with "Queued" status
    await expect(page.getByText("sample-nda.pdf")).toBeVisible({ timeout: 5_000 })
    await expect(page.getByText("sample-lease.docx")).toBeVisible({ timeout: 5_000 })

    // Count display should show "0 of 2 processed"
    await expect(page.getByText("0 of 2 processed")).toBeVisible()

    // "Start Processing" button should be visible
    await expect(
      page.getByRole("button", { name: "Start Processing" })
    ).toBeVisible()
  })

  test("start processing and verify sequential execution", async ({ page }) => {
    const { getRequestCount } = await mockAnalysisEndpoint(page)

    await page.goto("/batch")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload files
    const fileInput = page.locator('[data-testid="batch-file-input"]')
    await expect(
      page.getByRole("button", { name: "Upload multiple contract documents" })
    ).toBeVisible({ timeout: 10_000 })
    await fileInput.setInputFiles([SAMPLE_NDA_PDF, SAMPLE_LEASE_DOCX])

    // Wait for queue to show files
    await expect(page.getByText("sample-nda.pdf")).toBeVisible({ timeout: 5_000 })
    await expect(page.getByText("sample-lease.docx")).toBeVisible({ timeout: 5_000 })
    await expect(page.getByText("0 of 2 processed")).toBeVisible({ timeout: 5_000 })

    // Start processing
    await page.getByRole("button", { name: "Start Processing" }).click()

    // Wait for all items to complete — the count should reach "2 of 2"
    await expect(page.getByText("2 of 2 processed")).toBeVisible({ timeout: 60_000 })

    // Both items should be in the queue
    const queueItems = page.getByRole("listitem")
    const itemCount = await queueItems.count()
    expect(itemCount).toBe(2)

    // Verify analysis requests were made (at least 2, one per document)
    expect(getRequestCount()).toBeGreaterThanOrEqual(2)
  })

  test("remove item from queue before processing", async ({ page }) => {
    await page.goto("/batch")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload files
    const fileInput = page.locator('[data-testid="batch-file-input"]')
    await expect(
      page.getByRole("button", { name: "Upload multiple contract documents" })
    ).toBeVisible({ timeout: 10_000 })
    await fileInput.setInputFiles([SAMPLE_NDA_PDF, SAMPLE_LEASE_DOCX])

    await expect(page.getByText("sample-nda.pdf")).toBeVisible({ timeout: 5_000 })

    // Remove the first item
    const removeButtons = page.getByRole("button", { name: "Remove" })
    await removeButtons.first().click()

    // Only one item should remain
    const queueItems = page.getByRole("listitem")
    await expect(queueItems).toHaveCount(1, { timeout: 5_000 })
  })

  test("clear all removes all items from queue", async ({ page }) => {
    await page.goto("/batch")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload files
    const fileInput = page.locator('[data-testid="batch-file-input"]')
    await expect(
      page.getByRole("button", { name: "Upload multiple contract documents" })
    ).toBeVisible({ timeout: 10_000 })
    await fileInput.setInputFiles([SAMPLE_NDA_PDF, SAMPLE_LEASE_DOCX])
    await expect(page.getByText("sample-nda.pdf")).toBeVisible({ timeout: 5_000 })

    // Click "Clear All"
    await page.getByRole("button", { name: "Clear All" }).click()

    // Queue should be empty — the processing queue list should not be visible
    await expect(page.getByRole("list", { name: "Processing queue" })).not.toBeVisible({
      timeout: 5_000,
    })
  })

  test("batch page heading and description are visible", async ({ page }) => {
    await page.goto("/batch")

    await expect(page.getByText("Batch Contract Review")).toBeVisible({ timeout: 10_000 })
    await expect(
      page.getByText("Upload multiple contracts for sequential AI-powered analysis")
    ).toBeVisible()
  })
})
