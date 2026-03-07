/**
 * E2E: Performance Tests
 *
 * Covers:
 * - Scenario 8: Basic page load performance
 *
 * LIGHTHOUSE TESTING NOTE:
 * ========================
 * Full Lighthouse performance auditing (Performance score, LCP, FID, CLS)
 * requires either:
 *   1. The `playwright-lighthouse` package with a production build, or
 *   2. Running Lighthouse CLI as a separate CI step:
 *      npx lighthouse http://localhost:3000/review --output=json --output-path=./lighthouse-report.json
 *
 * Lighthouse needs a production build to produce meaningful results because
 * Next.js dev mode disables optimizations, code splitting, and caching.
 *
 * Recommended CI step (add to .github/workflows/e2e.yml):
 *   - name: Lighthouse audit
 *     run: |
 *       pnpm build
 *       pnpm start &
 *       npx wait-on http://localhost:3000
 *       npx lighthouse http://localhost:3000/review \
 *         --chrome-flags="--headless --no-sandbox" \
 *         --output=json --output-path=./lighthouse-report.json
 *       node -e "const r=require('./lighthouse-report.json'); \
 *         if(r.categories.performance.score<0.7) { \
 *           console.error('Lighthouse perf score too low:', r.categories.performance.score); \
 *           process.exit(1); \
 *         }"
 *
 * The tests below verify basic load-time requirements that can run in dev mode.
 */
import { test, expect } from "@playwright/test"

import {
  mockSupabaseAuth,
  mockAttestation,
  lockProviderSettings,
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
// Scenario 8: Performance — basic page load
// ---------------------------------------------------------------------------
test.describe("Performance", () => {
  test("review page loads within 5 seconds", async ({ page }) => {
    const startTime = Date.now()

    await page.goto("/review")

    // Wait for the main content to be interactive (attestation indicator + upload area)
    await expect(page.getByText("Review a Contract")).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    const loadTime = Date.now() - startTime

    // Page should load and become interactive within 5 seconds
    // (generous budget — dev mode is slower than production)
    expect(loadTime).toBeLessThan(5_000)
  })

  test("batch page loads within 5 seconds", async ({ page }) => {
    const startTime = Date.now()

    await page.goto("/batch")

    await expect(page.getByText("Batch Contract Review")).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    const loadTime = Date.now() - startTime

    expect(loadTime).toBeLessThan(5_000)
  })

  test("navigation between pages is fast", async ({ page }) => {
    // Load the review page first
    await page.goto("/review")
    await expect(page.getByText("Enclave Verified")).toBeVisible({ timeout: 15_000 })

    // Navigate to batch page
    const navStart = Date.now()
    await page.goto("/batch")
    await expect(page.getByText("Batch Contract Review")).toBeVisible({ timeout: 10_000 })
    const navTime = Date.now() - navStart

    // Subsequent navigation should be faster (assets cached)
    expect(navTime).toBeLessThan(5_000)
  })
})
