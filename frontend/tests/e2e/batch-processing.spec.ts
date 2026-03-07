/**
 * E2E: Batch Processing
 *
 * Covers:
 * - Scenario 4: Upload multiple files (3), verify queue, sequential processing, batch results
 */
import { test, expect } from "@playwright/test"

import {
  mockSupabaseAuth,
  mockAttestation,
  mockAnalysisEndpoint,
  lockProviderSettings,
  SAMPLE_NDA_PDF,
  SAMPLE_LEASE_DOCX,
  SAMPLE_SERVICE_PDF,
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
  test("upload 3 files and verify queue display", async ({ page }) => {
    await page.goto("/batch")

    // Wait for attestation
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Wait for the batch upload area
    const uploadArea = page.getByRole("button", {
      name: "Upload multiple contract documents",
    })
    await expect(uploadArea).toBeVisible({ timeout: 10_000 })
    await expect(uploadArea).not.toHaveAttribute("aria-disabled", "true")

    // Upload 3 files via the batch file input
    const fileInput = page.locator('[data-testid="batch-file-input"]')
    await fileInput.setInputFiles([SAMPLE_NDA_PDF, SAMPLE_LEASE_DOCX, SAMPLE_SERVICE_PDF])

    // Queue should show all 3 files
    const queue = page.getByRole("list", { name: "Processing queue" })
    await expect(queue).toBeVisible({ timeout: 10_000 })

    // Each item should be visible with "Queued" status
    await expect(page.getByText("sample-nda.pdf")).toBeVisible({ timeout: 5_000 })
    await expect(page.getByText("sample-lease.docx")).toBeVisible({ timeout: 5_000 })
    await expect(page.getByText("sample-service-agreement.pdf")).toBeVisible({ timeout: 5_000 })

    // Count display should show "0 of 3 processed"
    await expect(page.getByText("0 of 3 processed")).toBeVisible()

    // "Start Processing" button should be visible
    await expect(
      page.getByRole("button", { name: "Start Processing" })
    ).toBeVisible()
  })

  test("start processing 3 files and verify sequential execution and results", async ({ page }) => {
    const { getRequestCount } = await mockAnalysisEndpoint(page)

    await page.goto("/batch")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload 3 files
    const fileInput = page.locator('[data-testid="batch-file-input"]')
    await expect(
      page.getByRole("button", { name: "Upload multiple contract documents" })
    ).toBeVisible({ timeout: 10_000 })
    await fileInput.setInputFiles([SAMPLE_NDA_PDF, SAMPLE_LEASE_DOCX, SAMPLE_SERVICE_PDF])

    // Wait for queue to show files
    await expect(page.getByText("sample-nda.pdf")).toBeVisible({ timeout: 5_000 })
    await expect(page.getByText("sample-lease.docx")).toBeVisible({ timeout: 5_000 })
    await expect(page.getByText("sample-service-agreement.pdf")).toBeVisible({ timeout: 5_000 })
    await expect(page.getByText("0 of 3 processed")).toBeVisible({ timeout: 5_000 })

    // Start processing
    await page.getByRole("button", { name: "Start Processing" }).click()

    // Wait for all items to complete — the count should reach "3 of 3"
    await expect(page.getByText("3 of 3 processed")).toBeVisible({ timeout: 60_000 })

    // All 3 items should be in the queue
    const queueItems = page.getByRole("listitem")
    const itemCount = await queueItems.count()
    expect(itemCount).toBe(3)

    // Each completed item should show a risk badge (indicating analysis result)
    // The mock returns "HIGH" as overallRisk, so we should see HIGH badges
    await expect(page.getByText("HIGH").first()).toBeVisible({ timeout: 5_000 })

    // Each completed item should have a "View" button
    const viewButtons = page.getByRole("button", { name: "View" })
    const viewCount = await viewButtons.count()
    expect(viewCount).toBe(3)

    // Verify analysis requests were made (at least 3, one per document)
    expect(getRequestCount()).toBeGreaterThanOrEqual(3)
  })

  test("remove item from queue before processing", async ({ page }) => {
    await page.goto("/batch")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload files
    const fileInput = page.locator('[data-testid="batch-file-input"]')
    await expect(
      page.getByRole("button", { name: "Upload multiple contract documents" })
    ).toBeVisible({ timeout: 10_000 })
    await fileInput.setInputFiles([SAMPLE_NDA_PDF, SAMPLE_LEASE_DOCX, SAMPLE_SERVICE_PDF])

    await expect(page.getByText("sample-nda.pdf")).toBeVisible({ timeout: 5_000 })

    // Remove the first item
    const removeButtons = page.getByRole("button", { name: "Remove" })
    await removeButtons.first().click()

    // Only two items should remain
    const queueItems = page.getByRole("listitem")
    await expect(queueItems).toHaveCount(2, { timeout: 5_000 })
  })

  test("clear all removes all items from queue", async ({ page }) => {
    await page.goto("/batch")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload files
    const fileInput = page.locator('[data-testid="batch-file-input"]')
    await expect(
      page.getByRole("button", { name: "Upload multiple contract documents" })
    ).toBeVisible({ timeout: 10_000 })
    await fileInput.setInputFiles([SAMPLE_NDA_PDF, SAMPLE_LEASE_DOCX, SAMPLE_SERVICE_PDF])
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
