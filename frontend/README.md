# ClearContract Frontend

Next.js 16 application for AI-powered legal document analysis in a hardware-attested enclave. This is the browser-facing half of [ClearContract](../README.md) — it handles document upload, attestation verification, contract analysis display, redline decisions, exports, and billing.

## Application surfaces

### Contract review (`app/review/page.tsx`)
- Upload PDF or DOCX documents for clause-by-clause risk analysis
- Documents are parsed client-side (pdf.js for PDFs, mammoth for DOCX)
- Analysis streamed from vLLM over an attested TLS channel (Atlas WASM)
- Three-tab review layout: Summary (markdown risk report), Redlines (accept/reject/modify per clause), Risk Report (sortable clause table with severity badges)
- Download menu: PDF report, clean DOCX, redlined DOCX
- `SubscriptionGate` enforces billing limits before upload

### Batch processing (`app/batch/page.tsx`)
- Upload multiple documents for sequential analysis
- Processing queue with per-document status, progress tracking, and abort support
- Results dashboard with aggregated statistics
- Export as CSV or ZIP (all document reports)
- State persisted to localStorage (without document plaintext) for resume on page reload

### Settings (`app/settings/page.tsx`)
- Current plan display and usage statistics
- Upgrade options (per-document or unlimited subscription)
- GDPR account deletion with multi-step confirmation

### Landing page (`app/page.tsx`)
- Hero with prompt + attachment form; stores initial context in `sessionStorage` for handoff to the review page
- Trust badges and security flow diagram
- Floating feedback button (`/api/feedback`)

### Authentication
- `/sign-in` — Supabase email/password form
- `middleware.ts` refreshes sessions on every request
- `SupabaseAuthListener` syncs auth state between SSR and client

### Confidential AI workspace (`app/confidential-ai/page.tsx`)
- Streaming chat client with reasoning panel, cache salt, file uploads
- Provider settings in browser storage (localStorage for base/model, sessionStorage for tokens)
- Proxied through `/api/chat/completions`

## Stack

- **Next.js 16** (app router) + **React 19**, TypeScript strict mode, `@/*` path alias
- **Tailwind 3.4** + Radix/shadcn UI + Geist font. Theme tokens in `styles/globals.css`
- **Supabase** (`@supabase/ssr` + `@supabase/supabase-js`) for auth and database
- **Stripe** for billing (checkout sessions, webhooks, subscription lifecycle)
- **Atlas WASM** (`@concrete-security/atlas-wasm`) for aTLS connections to the TEE
- **pdf.js** for PDF parsing, **mammoth** for DOCX parsing
- **jsPDF** + **jspdf-autotable** for PDF report generation, **docx** for DOCX export
- **pnpm 10.15.1**, Vitest, Playwright, `next lint`

## Repository layout

| Path | Description |
| --- | --- |
| `app/` | Route tree: landing, review, batch, settings, auth, confidential-ai, API routes |
| `app/api/billing/` | Stripe checkout session creation and webhook handler |
| `app/api/account/delete/` | GDPR account deletion endpoint |
| `app/api/feedback/` | Feedback intake with anti-bot protections |
| `components/` | Review layout, attestation indicator, document upload, subscription gate, redline cards, export menu, batch UI |
| `hooks/` | `use-attestation`, `use-analysis`, `use-document-upload`, `use-batch-processing`, `use-redline-decisions`, `use-subscription`, `use-form-token` |
| `lib/atlas-client.ts` | Atlas WASM wrapper: aTLS client creation, proxy URL, target host derivation, policy parsing |
| `lib/analysis-client.ts` | Streaming analysis client: sends document text to vLLM, parses structured JSON response |
| `lib/billing/` | Stripe client wrapper (`stripe-client.ts`) and shared constants (`constants.ts`, `FREE_TIER_LIMIT = 3`) |
| `lib/export/` | Export engines: `pdf-report.ts`, `docx-clean.ts`, `docx-redlined.ts`, `batch-export.ts` |
| `lib/types/` | TypeScript types: `analysis.ts`, `attestation.ts`, `batch.ts`, `document.ts`, `export.ts` |
| `lib/security/` | Form tokens, rate limiting, origin checks |
| `lib/supabase/` | Supabase client factories (browser, server, route handler, service role) |
| `lib/test-mode.ts` | Shared `ATTESTATION_TEST_MODE` constant (guards `NODE_ENV !== "production"`) |
| `supabase/` | SQL schema with `user_usage` table, indexes, and RLS policies |
| `tests/unit/` | Vitest suites (~250 test cases) |
| `tests/e2e/` | Playwright tests (~31 tests): review flow, batch, export, attestation, performance |
| `tests/fixtures/` | Sample PDF/DOCX files for E2E tests |

## Getting started

### 1. Install dependencies

```bash
pnpm install
```

### 2. Configure environment

```bash
cp .env.production.example .env.local
```

Required variables:

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-side only) |
| `FORM_TOKEN_SECRET` | HMAC key for form tokens (`openssl rand -hex 32`) |

Optional (for full functionality):

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_ATTESTATION_BASE_URL` | Attestation service URL (e.g., `https://vllm.concrete-security.com`) |
| `NEXT_PUBLIC_VLLM_BASE_URL` | Default vLLM provider URL |
| `NEXT_PUBLIC_VLLM_MODEL` | Default model identifier |
| `NEXT_PUBLIC_ATLAS_PROXY_URL` | Atlas aTLS proxy WebSocket URL |
| `STRIPE_SECRET_KEY` | Stripe secret key (live or test) |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `STRIPE_PRICE_ID_PER_DOC` | Stripe price ID for per-document plan |
| `STRIPE_PRICE_ID_UNLIMITED` | Stripe price ID for unlimited plan |
| `NEXT_PUBLIC_ATTESTATION_TEST_MODE` | Set `true` for dev/test to skip DCAP verification |

### 3. Supabase setup

1. Create a Supabase project; add `http://localhost:3000/auth/callback` to allowed redirect URLs
2. Run `supabase/schema.sql` to create the database schema, `user_usage` table, indexes, and RLS policies
3. Tag admin users: `update auth.users set raw_app_meta_data = jsonb_set(coalesce(raw_app_meta_data, '{}'), '{roles}', '["admin"]'::jsonb, true) where email = 'you@example.com';`

### 4. Run locally

```bash
pnpm dev --hostname 0.0.0.0 --port 3000
```

Visit `http://localhost:3000`.

### 5. Build for production

```bash
pnpm build && pnpm start
```

## Testing

| Command | Description |
| --- | --- |
| `pnpm lint` | ESLint with repo-specific overrides |
| `pnpm test:unit` | Vitest unit tests (coverage in `test-results/unit/coverage`) |
| `pnpm test:e2e` | Playwright E2E tests (requires dev server on `http://127.0.0.1:3000`) |
| `make test` | Full suite with required env vars (`FORM_TOKEN_SECRET`, attestation flags) |

### E2E test structure

- `single-document-review.spec.ts` — Happy path NDA upload through 4 redline decisions + downloads
- `attestation-failure.spec.ts` — File validation, analysis errors, attestation flow
- `batch-processing.spec.ts` — Multi-file upload, queue display, sequential processing
- `export.spec.ts` — Review layout tabs, keyboard navigation, redline persistence
- `performance.spec.ts` — Page load times

E2E tests use `NEXT_PUBLIC_ATTESTATION_TEST_MODE=true` and mock the analysis endpoint via Playwright route interception. The mock provider URL uses `https://e2e-vllm.test` (not localhost) because Playwright can only intercept non-localhost requests.

## Architecture notes

### aTLS connection flow

1. Browser loads Atlas WASM module (`@concrete-security/atlas-wasm`)
2. Connects via WebSocket to the Atlas proxy (`NEXT_PUBLIC_ATLAS_PROXY_URL`)
3. Proxy bridges WebSocket to TCP, forwarding raw bytes to the TEE
4. WASM client performs TLS 1.3 handshake over the proxied connection
5. Client fetches TDX quote and verifies attestation using DCAP
6. On success, `onAttestation` callback receives `{ trusted, teeType, tcbStatus }`
7. UI unblocks uploads and shows verified attestation badge

### Analysis streaming

`lib/analysis-client.ts` sends the document text to vLLM's `/v1/chat/completions` endpoint via the attested fetch function. The response is a streaming SSE of JSON chunks that get accumulated and parsed into an `AnalysisResult` with clauses, risk scores, and redline suggestions.

### Export engines

All export happens client-side — no document content leaves the browser:

- **PDF report** (`lib/export/pdf-report.ts`) — jsPDF + autotable with risk summary and clause details
- **Clean DOCX** (`lib/export/docx-clean.ts`) — Accepted redlines applied, rejected ones kept as-is
- **Redlined DOCX** (`lib/export/docx-redlined.ts`) — Track-changes style with insertions/deletions
- **Batch CSV** (`lib/export/batch-export.ts`) — Aggregated results across multiple documents
- **Batch ZIP** (`lib/export/batch-export.ts`) — Individual PDF reports bundled

### Billing flow

1. `use-subscription` hook reads `user_usage` from Supabase to determine tier and usage
2. `SubscriptionGate` component blocks uploads when free tier (3 docs) is exhausted
3. `/api/billing` creates Stripe checkout sessions with `client_reference_id` = Supabase user ID
4. `/api/billing/webhook` handles `checkout.session.completed`, `customer.subscription.deleted`, `invoice.payment_failed`
5. Webhook updates `user_usage` row in Supabase via service role client

## Security

- CSP, HSTS, Referrer Policy, Permissions Policy defined in `next.config.mjs`
- API routes enforce same-origin checks, JSON content-type validation, and signed form tokens
- Rate limiting: 3 feedback requests / 2 minutes / IP
- Markdown rendering sanitized with `rehype-sanitize`
- Test mode (`ATTESTATION_TEST_MODE`) guarded by `NODE_ENV !== "production"` — cannot activate in production builds
- No document content stored in Supabase, Stripe metadata, Vercel logs, or localStorage (batch progress strips `originalText`)
