# CLAUDE.md — Frontend

Development guide for Claude Code when working in the `frontend/` directory.

## Quick reference

```bash
pnpm install                  # Install deps (pnpm 10.15.1 pinned)
pnpm dev                      # Dev server on :3000
pnpm build                    # Production build
pnpm lint                     # ESLint
pnpm test:unit                # Vitest
pnpm test:e2e                 # Playwright (needs dev server running)
```

Single unit test: `pnpm test:unit -- tests/unit/file.test.ts`
Single E2E test: `pnpm test:e2e -- tests/e2e/file.spec.ts --headed`

## Code style

- TypeScript strict mode, `@/*` path alias (maps to project root)
- 2-space indentation, double quotes
- Kebab-case filenames (`document-upload.tsx`), PascalCase components (`DocumentUpload`)
- Tailwind utility classes; CSS variables in `styles/globals.css`
- Prefer existing shadcn/ui components from `components/ui/` before creating new ones

## Key architecture patterns

### aTLS fetch injection

The attested TLS connection produces a `fetch`-compatible function. This is passed as `fetchImpl` parameter to analysis and chat functions rather than using global `fetch`:

```
createAtlasClient(config) → fetchFn
analysis.analyze(text, fetchFn)
```

In test mode (`ATTESTATION_TEST_MODE`), regular `fetch` is used instead. Test mode is defined in `lib/test-mode.ts` and is guarded by `NODE_ENV !== "production"`.

### Attestation flow

`hooks/use-attestation.ts` manages the connection lifecycle:
- Connects via Atlas WASM → WebSocket proxy → TEE
- Verifies TDX quote client-side (DCAP)
- Exposes `{ attestation, isVerified, retry }`
- All upload/analysis UI is gated on `isVerified`

### Analysis streaming

`lib/analysis-client.ts` sends text to `/v1/chat/completions` via the attested fetch, parses streaming SSE into an `AnalysisResult`. The result contains:
- `clauses: AnalyzedClause[]` — each with `id`, `title`, `originalText`, `riskLevel`, `explanation`, optional `redline`
- `summary: string` — markdown risk overview

### Type system

All domain types are in `lib/types/`:
- `analysis.ts` — `AnalysisResult`, `AnalyzedClause`, `RedlineDecision`, `RiskLevel`
- `attestation.ts` — `AttestationState`, `AttestationResult`
- `batch.ts` — `BatchItem`, `BatchStatus`
- `document.ts` — `ParsedDocument`
- `export.ts` — Export option types

### Billing

- `lib/billing/constants.ts` — `FREE_TIER_LIMIT = 3` (shared across hooks, components, API routes)
- `lib/billing/stripe-client.ts` — Server-side Stripe SDK wrapper (dynamic import)
- `hooks/use-subscription.ts` — Reads `user_usage` from Supabase, exposes `canProcess`, `tier`, `documentsRemaining`
- `components/subscription-gate.tsx` — Wraps upload sections, blocks when limit reached
- Stripe webhook uses `client_reference_id` (Supabase user ID) for user lookup

### Export (all client-side)

`lib/export/` contains four export engines:
- `pdf-report.ts` — jsPDF + autotable
- `docx-clean.ts` — Accepted redlines applied
- `docx-redlined.ts` — Track-changes style
- `batch-export.ts` — CSV and ZIP for batch results

## API routes

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/form-token` | POST | Generate HMAC form token (anti-bot) |
| `/api/billing` | POST | Create Stripe checkout session |
| `/api/billing/webhook` | POST | Stripe webhook handler |
| `/api/account/delete` | DELETE | GDPR account deletion |
| `/api/feedback` | POST | User feedback submission |
| `/api/example-docs/[id]` | GET | Serve example documents |

## File locations

| What | Where |
|------|-------|
| Route pages | `app/review/`, `app/batch/`, `app/settings/`, `app/confidential-ai/` |
| API routes | `app/api/billing/`, `app/api/account/delete/`, `app/api/feedback/`, `app/api/form-token/`, `app/api/example-docs/` |
| aTLS client | `lib/atlas-client.ts` |
| Analysis client | `lib/analysis-client.ts` |
| Stripe integration | `lib/billing/stripe-client.ts`, `app/api/billing/route.ts`, `app/api/billing/webhook/route.ts` |
| Supabase types | `lib/supabase/types.ts` |
| DB schema | `supabase/schema.sql` |
| Unit tests | `tests/unit/` |
| E2E tests | `tests/e2e/` |
| E2E helpers | `tests/e2e/helpers/mocks.ts` |
| Test fixtures | `tests/fixtures/` (sample PDF/DOCX) |

## Testing conventions

### Unit tests (Vitest)

- Co-located in `tests/unit/` mirroring the source structure
- Mock Supabase with `vi.mock("@/lib/supabase/route-handler")` or similar
- Mock Stripe with `vi.mock("@/lib/billing/stripe-client")`
- Use `@testing-library/react` for component tests
- Coverage output in `test-results/unit/coverage`

### E2E tests (Playwright)

- Located in `tests/e2e/`
- Shared helpers in `tests/e2e/helpers/mocks.ts`: `mockSupabaseAuth`, `mockAttestation`, `mockAnalysisEndpoint`, `buildAnalysisStreamBody`, `uploadFileViaInput`
- Mock provider URL is `https://e2e-vllm.test` (not localhost — Playwright cannot intercept localhost)
- Set `NEXT_PUBLIC_ATTESTATION_TEST_MODE=true` to bypass real DCAP verification
- Accessibility tests use `@axe-core/playwright` checking for serious+critical violations

## Environment variables

Required for development:
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase
- `FORM_TOKEN_SECRET` — HMAC key for form tokens
- `NEXT_PUBLIC_ATTESTATION_TEST_MODE=true` — Skip DCAP for local dev

See `.env.production.example` for the complete list.

## Safety rules

- **Never store document content server-side** — no Supabase writes, no logs, no Stripe metadata
- **Attestation gates all uploads** — `isVerified` must be true before any document processing
- **Test mode cannot run in production** — `lib/test-mode.ts` checks `NODE_ENV !== "production"`
- **Redlines are never auto-accepted** — `use-redline-decisions` defaults all to `"pending"`
- **Batch localStorage strips plaintext** — `originalText` is removed before serialization
- **rehype-sanitize on all markdown rendering** — prevents XSS from model output
