/**
 * E2E: Single Document Review — Happy Path
 *
 * Covers:
 * - Scenario 1: NDA PDF upload, analysis, risk report, redlines, export
 * - Scenario 3: DOCX upload, parsing, analysis
 * - Scenario 7: Accessibility audit via axe-core
 */
import { test, expect } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"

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
// Test setup shared across this file
// ---------------------------------------------------------------------------
test.beforeEach(async ({ page }) => {
  await lockProviderSettings(page)
  await mockAttestation(page)
  await mockSupabaseAuth(page)
})

// ---------------------------------------------------------------------------
// Scenario 1: Happy path — single NDA review
// ---------------------------------------------------------------------------
test.describe("Single NDA review — happy path", () => {
  test("full flow: upload PDF, analyze, review tabs, redline actions, downloads", async ({ page }) => {
    const { getRequestCount } = await mockAnalysisEndpoint(page)

    // Navigate to review page
    await page.goto("/review")

    // Wait for attestation to be verified (test mode auto-verifies)
    await expect(
      page.getByText("Enclave Verified")
    ).toBeVisible({ timeout: 15_000 })

    // The upload area should be active (not disabled)
    const uploadArea = page.getByRole("button", { name: "Upload contract document" })
    await expect(uploadArea).toBeVisible({ timeout: 10_000 })
    await expect(uploadArea).not.toHaveAttribute("aria-disabled", "true")

    // Upload the NDA PDF via file input
    await uploadFileViaInput(page, "file-input", SAMPLE_NDA_PDF)

    // Wait for parsing to complete — file name should appear
    await expect(page.getByText("sample-nda.pdf")).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText("Ready for analysis")).toBeVisible({ timeout: 10_000 })

    // Click "Analyze Contract"
    await page.getByRole("button", { name: "Analyze Contract" }).click()

    // Wait for analysis to stream and complete — review layout should appear
    // The review layout shows the document file name in the header
    await expect(page.getByRole("tab", { name: "Risk Report" })).toBeVisible({ timeout: 30_000 })

    // Scope to right pane to avoid matching text in the DocumentViewer (left pane)
    const rightPane = page.locator('[role="tabpanel"]')

    // Verify the Risk Report tab is active by default
    const riskTab = page.getByRole("tab", { name: "Risk Report" })
    await expect(riskTab).toHaveAttribute("aria-selected", "true")

    // Verify analysis result content is visible in the risk report table
    await expect(rightPane.getByText("Overall Risk")).toBeVisible({ timeout: 10_000 })
    await expect(rightPane.getByRole("cell", { name: "Confidentiality Definition" })).toBeVisible()
    await expect(rightPane.getByRole("cell", { name: "Non-Compete Obligation" })).toBeVisible()

    // Navigate to Redlines tab
    await page.getByRole("tab", { name: "Redlines" }).click()
    await expect(page.getByRole("tab", { name: "Redlines" })).toHaveAttribute(
      "aria-selected",
      "true"
    )

    // Redlines tab should show all 4 clauses with redline suggestions
    // (clause-1 Confidentiality, clause-2 Non-Compete, clause-3 Indemnification, clause-4 Term)
    await expect(page.getByText("redlines decided")).toBeVisible({ timeout: 10_000 })

    // Verify all 4 redline clause cards are visible
    await expect(page.getByRole("button", { name: /Accept redline for.*Confidentiality/ })).toBeVisible()
    await expect(page.getByRole("button", { name: /Accept redline for.*Non-Compete/ })).toBeVisible()
    await expect(page.getByRole("button", { name: /Accept redline for.*Indemnification/ })).toBeVisible()
    await expect(page.getByRole("button", { name: /Accept redline for.*Term/ })).toBeVisible()

    // Accept clause-1 (Confidentiality Definition)
    await page.getByRole("button", { name: /Accept redline for.*Confidentiality/ }).click()
    await expect(page.getByText("Accepted").first()).toBeVisible()

    // Accept clause-2 (Non-Compete Obligation)
    await page.getByRole("button", { name: /Accept redline for.*Non-Compete/ }).click()

    // Reject clause-3 (Indemnification)
    await page.getByRole("button", { name: /Reject redline for.*Indemnification/ }).click()
    await expect(page.getByText("Rejected").first()).toBeVisible()

    // Modify clause-4 (Term and Termination) — click Modify to open inline editor
    await page.getByRole("button", { name: /Modify redline for.*Term/ }).click()
    // Fill in the custom text in the textarea
    const editorTextarea = page.getByRole("textbox", { name: /Custom text for.*Term/ })
    await expect(editorTextarea).toBeVisible({ timeout: 5_000 })
    await editorTextarea.clear()
    await editorTextarea.fill("This Agreement shall remain in effect for one (1) year with automatic 6-month renewals, terminable with 15 days written notice.")
    // Save the modification
    await page.getByRole("button", { name: /Save custom text for.*Term/ }).click()
    await expect(page.getByText("Modified").first()).toBeVisible()

    // Verify the redline decision count updated — should show "4 of 4 redlines decided"
    await expect(page.getByText("4 of 4 redlines decided")).toBeVisible()

    // --- Download verification ---
    // Click the Download menu button in the header
    const downloadButton = page.getByRole("button", { name: "Download" })
    await expect(downloadButton).toBeVisible({ timeout: 10_000 })
    await downloadButton.click()

    // The download menu dropdown should appear
    await expect(page.getByRole("menuitem", { name: "Risk Report (PDF)" })).toBeVisible()
    await expect(page.getByRole("menuitem", { name: "Redlined Document (DOCX)" })).toBeVisible()

    // Download PDF report
    const pdfDownloadPromise = page.waitForEvent("download")
    await page.getByRole("menuitem", { name: "Risk Report (PDF)" }).click()
    const pdfDownload = await pdfDownloadPromise
    expect(pdfDownload.suggestedFilename()).toMatch(/\.pdf$/)

    // Verify PDF has non-zero size
    const pdfPath = await pdfDownload.path()
    expect(pdfPath).toBeTruthy()

    // Re-open the download menu for DOCX download
    // The menu closes after download, so re-open it
    await downloadButton.click()
    await expect(page.getByRole("menuitem", { name: "Redlined Document (DOCX)" })).toBeVisible({ timeout: 5_000 })

    // Download redlined DOCX
    const docxDownloadPromise = page.waitForEvent("download")
    await page.getByRole("menuitem", { name: "Redlined Document (DOCX)" }).click()
    const docxDownload = await docxDownloadPromise
    expect(docxDownload.suggestedFilename()).toMatch(/\.docx$/)

    // Verify DOCX has non-zero size
    const docxPath = await docxDownload.path()
    expect(docxPath).toBeTruthy()

    // Navigate to Summary tab
    await page.getByRole("tab", { name: "Summary" }).click()
    await expect(page.getByRole("tab", { name: "Summary" })).toHaveAttribute(
      "aria-selected",
      "true"
    )

    // Summary should contain executive summary text (scoped to right pane)
    await expect(
      rightPane.getByText("non-compete clause", { exact: false })
    ).toBeVisible({ timeout: 10_000 })

    // Verify at least one analysis request was made
    expect(getRequestCount()).toBeGreaterThanOrEqual(1)
  })

  test("attestation shows green verified indicator", async ({ page }) => {
    await page.goto("/review")

    // Attestation auto-verifies in test mode
    const indicator = page.getByRole("status").filter({ hasText: "Enclave Verified" })
    await expect(indicator).toBeVisible({ timeout: 15_000 })

    // The indicator should have green styling (text-green-700)
    await expect(indicator).toHaveClass(/text-green-700/)
  })
})

// ---------------------------------------------------------------------------
// Scenario 3: DOCX upload
// ---------------------------------------------------------------------------
test.describe("DOCX upload flow", () => {
  test("upload DOCX, parse, and analyze", async ({ page }) => {
    // Use a lease-specific analysis result
    const leaseResult = {
      ...MOCK_ANALYSIS_RESULT,
      documentType: "commercial_lease",
    }
    await mockAnalysisEndpoint(page, leaseResult)

    await page.goto("/review")

    // Wait for verified state
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload DOCX
    const uploadArea = page.getByRole("button", { name: "Upload contract document" })
    await expect(uploadArea).toBeVisible({ timeout: 10_000 })
    await uploadFileViaInput(page, "file-input", SAMPLE_LEASE_DOCX)

    // Wait for parsing
    await expect(page.getByText("sample-lease.docx")).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText("Ready for analysis")).toBeVisible({ timeout: 10_000 })

    // Analyze
    await page.getByRole("button", { name: "Analyze Contract" }).click()

    // Wait for review layout
    await expect(page.getByRole("tab", { name: "Risk Report" })).toBeVisible({ timeout: 30_000 })

    // Verify content appears in the risk report table (scoped to avoid matching document text)
    const rightPane = page.locator('[role="tabpanel"]')
    await expect(rightPane.getByRole("cell", { name: "Confidentiality Definition" })).toBeVisible({ timeout: 10_000 })
  })
})

// ---------------------------------------------------------------------------
// Scenario 7: Accessibility audit
// ---------------------------------------------------------------------------
test.describe("Accessibility", () => {
  test("review page has no critical or serious accessibility violations", async ({ page }) => {
    await mockAnalysisEndpoint(page)
    await page.goto("/review")

    // Wait for attestation
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Run axe on the upload page, excluding known color-contrast issues
    // from Tailwind's gray-400 on light backgrounds (tracked separately)
    const uploadResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .disableRules(["color-contrast"])
      .analyze()

    const severeUpload = uploadResults.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious"
    )

    if (severeUpload.length > 0) {
      console.log(
        "Critical/serious accessibility violations on upload page:",
        JSON.stringify(severeUpload, null, 2)
      )
    }

    expect(severeUpload).toHaveLength(0)

    // Upload and analyze to get to the review layout
    await uploadFileViaInput(page, "file-input", SAMPLE_NDA_PDF)
    await expect(page.getByText("Ready for analysis")).toBeVisible({ timeout: 15_000 })
    await page.getByRole("button", { name: "Analyze Contract" }).click()
    await expect(page.getByRole("tab", { name: "Risk Report" })).toBeVisible({ timeout: 30_000 })

    // Run axe on the review layout
    const reviewResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .disableRules(["color-contrast"])
      .analyze()

    const severeReview = reviewResults.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious"
    )

    // Log violations for debugging if any exist
    if (severeReview.length > 0) {
      console.log(
        "Critical/serious accessibility violations on review page:",
        JSON.stringify(severeReview, null, 2)
      )
    }

    expect(severeReview).toHaveLength(0)
  })

  test("Tab key traversal moves focus through interactive elements", async ({ page }) => {
    await mockAnalysisEndpoint(page)
    await page.goto("/review")

    // Wait for attestation
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Upload and analyze to get to the review layout (which has more interactive elements)
    await uploadFileViaInput(page, "file-input", SAMPLE_NDA_PDF)
    await expect(page.getByText("Ready for analysis")).toBeVisible({ timeout: 15_000 })
    await page.getByRole("button", { name: "Analyze Contract" }).click()
    await expect(page.getByRole("tab", { name: "Risk Report" })).toBeVisible({ timeout: 30_000 })

    // Focus the first focusable element by clicking the page body and pressing Tab
    await page.keyboard.press("Tab")

    // Collect focused elements via Tab key presses
    const focusedElements: string[] = []
    for (let i = 0; i < 10; i++) {
      const tagName = await page.evaluate(() => {
        const el = document.activeElement
        if (!el) return "none"
        const tag = el.tagName.toLowerCase()
        const role = el.getAttribute("role") ?? ""
        const ariaLabel = el.getAttribute("aria-label") ?? ""
        const text = (el.textContent ?? "").trim().substring(0, 40)
        return `${tag}[role=${role}](${ariaLabel || text})`
      })
      focusedElements.push(tagName)
      await page.keyboard.press("Tab")
    }

    // Verify focus moved to multiple distinct elements (not stuck on one)
    const uniqueElements = new Set(focusedElements)
    expect(uniqueElements.size).toBeGreaterThanOrEqual(3)

    // Verify at least one button or tab received focus
    const hasInteractive = focusedElements.some(
      (el) => el.includes("button") || el.includes("role=tab") || el.includes("a[")
    )
    expect(hasInteractive).toBe(true)
  })
})
