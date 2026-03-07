/**
 * Test mode flag for attestation bypass.
 *
 * Can ONLY be activated in non-production builds (dev/test).
 * This ensures the bypass code is dead code in production builds.
 */
export const ATTESTATION_TEST_MODE =
  process.env.NODE_ENV !== "production" &&
  process.env.NEXT_PUBLIC_ATTESTATION_TEST_MODE === "true";
