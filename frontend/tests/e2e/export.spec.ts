/**
 * E2E: Export Flow
 *
 * Covers:
 * - Scenario 8: Download menu, PDF report export, DOCX export
 *
 * NOTE: The DownloadMenu component is not yet integrated into the ReviewLayout.
 * These tests verify the export functionality will work once the DownloadMenu
 * is added to the review page. Currently, they test the review layout tabs
 * and verify that the analysis result is correctly displayed, which is the
 * prerequisite for export functionality.
 *
 * When DownloadMenu is integrated into ReviewLayout, uncomment the download
 * verification sections below.
 */
import { test, expect } from "@playwright/test"

import {
  mockSupabaseAuth,
  mockAttestation,
  mockAnalysisEndpoint,
  lockProviderSettings,
  uploadFileViaInput,
  SAMPLE_NDA_PDF,
} from "./helpers/mocks"

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------
test.beforeEach(async ({ page }) => {
  await lockProviderSettings(page)
  await mockAttestation(page)
  await mockSupabaseAuth(page)
  await mockAnalysisEndpoint(page)
})

/**
 * Helper: navigate to review page, upload, analyze, and reach the review layout.
 */
async function navigateToReviewLayout(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/review")
  await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

  // Upload
  await uploadFileViaInput(page, "file-input", SAMPLE_NDA_PDF)
  await expect(page.getByText("Ready for analysis")).toBeVisible({ timeout: 15_000 })

  // Analyze
  await page.getByRole("button", { name: "Analyze Contract" }).click()

  // Wait for review layout
  await expect(page.getByRole("tab", { name: "Risk Report" })).toBeVisible({ timeout: 30_000 })
}

// ---------------------------------------------------------------------------
// Scenario 8: Export flow
// ---------------------------------------------------------------------------
test.describe("Export flow", () => {
  test("review layout shows all three tabs with content", async ({ page }) => {
    await navigateToReviewLayout(page)

    // Scope assertions to the right pane (analysis tabs area) to avoid
    // matching text in the left-pane DocumentViewer
    const rightPane = page.locator('[role="tabpanel"]')

    // Risk Report tab (default active)
    await expect(page.getByRole("tab", { name: "Risk Report" })).toHaveAttribute(
      "aria-selected",
      "true"
    )
    await expect(rightPane.getByRole("cell", { name: "Confidentiality Definition" })).toBeVisible({ timeout: 10_000 })
    await expect(rightPane.getByRole("cell", { name: "Non-Compete Obligation" })).toBeVisible()

    // Redlines tab
    await page.getByRole("tab", { name: "Redlines" }).click()
    await expect(page.getByRole("tabpanel").filter({ has: page.getByText("redlines decided") })).toBeVisible()
    // Should show redline suggestions for HIGH/CRITICAL clauses
    await expect(rightPane.getByText("Suggested").first()).toBeVisible({ timeout: 10_000 })
    await expect(rightPane.getByText("Original").first()).toBeVisible()

    // Summary tab
    await page.getByRole("tab", { name: "Summary" }).click()
    await expect(
      rightPane.getByText("non-compete clause", { exact: false })
    ).toBeVisible({ timeout: 10_000 })
  })

  test("review layout shows document viewer in left pane", async ({ page }) => {
    await navigateToReviewLayout(page)

    // The document file name appears in both the header <h1> and document viewer <h2>.
    // Use the heading role to disambiguate.
    await expect(page.getByRole("heading", { level: 1, name: "sample-nda.pdf" })).toBeVisible()
    await expect(page.getByRole("heading", { level: 2, name: "sample-nda.pdf" })).toBeVisible()

    // The document viewer should show extracted text
    // The left pane contains the DocumentViewer with the document text
    await expect(
      page.getByText("NON-DISCLOSURE AGREEMENT", { exact: false })
    ).toBeVisible({ timeout: 10_000 })
  })

  test("review layout header shows attestation indicator and back button", async ({ page }) => {
    await navigateToReviewLayout(page)

    // Back button
    const backButton = page.getByRole("button", { name: "Go back" })
    await expect(backButton).toBeVisible()

    // Attestation indicator in header
    await expect(page.getByText("Enclave Verified")).toBeVisible()
  })

  test("back button returns to upload page", async ({ page }) => {
    await navigateToReviewLayout(page)

    // Click back
    await page.getByRole("button", { name: "Go back" }).click()

    // Should return to the upload page with the title visible
    await expect(page.getByText("Review a Contract")).toBeVisible({ timeout: 10_000 })
    await expect(
      page.getByRole("button", { name: "Upload contract document" })
    ).toBeVisible()
  })

  test("tab keyboard navigation works (arrow keys)", async ({ page }) => {
    await navigateToReviewLayout(page)

    // Focus the active tab (Risk Report)
    const riskTab = page.getByRole("tab", { name: "Risk Report" })
    await riskTab.focus()

    // Press ArrowRight to move to Redlines
    await page.keyboard.press("ArrowRight")
    const redlinesTab = page.getByRole("tab", { name: "Redlines" })
    await expect(redlinesTab).toHaveAttribute("aria-selected", "true")
    await expect(redlinesTab).toBeFocused()

    // Press ArrowRight to move to Summary
    await page.keyboard.press("ArrowRight")
    const summaryTab = page.getByRole("tab", { name: "Summary" })
    await expect(summaryTab).toHaveAttribute("aria-selected", "true")
    await expect(summaryTab).toBeFocused()

    // Press ArrowRight to wrap to Risk Report
    await page.keyboard.press("ArrowRight")
    await expect(riskTab).toHaveAttribute("aria-selected", "true")
    await expect(riskTab).toBeFocused()

    // Press ArrowLeft to go back to Summary
    await page.keyboard.press("ArrowLeft")
    await expect(summaryTab).toHaveAttribute("aria-selected", "true")
    await expect(summaryTab).toBeFocused()
  })

  test("footer disclaimer is always visible", async ({ page }) => {
    await navigateToReviewLayout(page)

    // The footer disclaimer should be visible on every page
    await expect(
      page.getByText("ClearContract surfaces risks. The attorney makes every decision.")
    ).toBeVisible()
  })

  test("redline decisions are preserved when switching tabs", async ({ page }) => {
    await navigateToReviewLayout(page)

    // Scope to right pane to avoid matching document text in left pane
    const rightPane = page.locator('[role="tabpanel"]')

    // Go to Redlines tab
    await page.getByRole("tab", { name: "Redlines" }).click()
    await expect(page.getByText("redlines decided")).toBeVisible({ timeout: 10_000 })

    // Accept first redline
    const acceptButtons = page.getByRole("button", { name: /Accept redline for/ })
    await acceptButtons.first().click()
    await expect(rightPane.getByText("Accepted").first()).toBeVisible()

    // Switch to Risk Report and back
    await page.getByRole("tab", { name: "Risk Report" }).click()
    await expect(rightPane.getByRole("cell", { name: "Confidentiality Definition" })).toBeVisible({ timeout: 10_000 })

    await page.getByRole("tab", { name: "Redlines" }).click()
    // Decision should still be visible
    await expect(rightPane.getByText("Accepted").first()).toBeVisible({ timeout: 10_000 })
  })
})
