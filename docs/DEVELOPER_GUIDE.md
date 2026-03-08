# ClearContract Developer Guide

> **Audience:** Any developer taking over ClearContract. This document covers everything you need to understand, develop, test, and deploy the system.

---

## Table of Contents

1. [System Overview](#system-overview)
2. [Repository Layout](#repository-layout)
3. [Local Development Setup](#local-development-setup)
4. [Frontend (Next.js)](#frontend-nextjs)
5. [CVM Services (Shade Framework)](#cvm-services-shade-framework)
6. [Monitoring Stack](#monitoring-stack)
7. [Scripts and Utilities](#scripts-and-utilities)
8. [Security Architecture](#security-architecture)
9. [Deployment](#deployment)
10. [Common Tasks](#common-tasks)
11. [Troubleshooting](#troubleshooting)
12. [Key Decisions and Trade-offs](#key-decisions-and-trade-offs)

---

## System Overview

ClearContract is a Confidential AI platform for legal document analysis. Attorneys upload contracts, receive clause-by-clause risk analysis with suggested redlines, and export clean or redlined documents. The core guarantee: **document plaintext never leaves the browser and the TEE (Trusted Execution Environment).**

### How data flows

```
1. Browser loads Atlas WASM library
2. Atlas establishes aTLS (attested TLS) connection to CVM
3. Client-side DCAP verification of TDX attestation quote
4. If verified: "Enclave Verified" badge shown, uploads enabled
5. User uploads PDF/DOCX → parsed to text in browser
6. Text sent over aTLS to vLLM inside TEE
7. vLLM streams structured analysis back
8. User reviews clause-by-clause, accepts/rejects redlines
9. User exports results (PDF report, clean DOCX, redlined DOCX, CSV)
10. TEE memory cleared — zero server-side retention
```

### Components

| Component | Tech | Location | Deploys To |
|-----------|------|----------|------------|
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind, shadcn/ui | `frontend/` | Vercel |
| **CVM** | Docker services via Shade framework, vLLM, nginx, TDX attestation | `cvm/` | Phala Cloud (or any TDX host) |
| **Monitoring** | Prometheus + Grafana | `monitoring/` | Alongside CVM or separate |
| **Scripts** | Bash + Python deployment/policy utilities | `scripts/` | Local machine |

---

## Repository Layout

```
clearcontract/
├── frontend/                    # Next.js application
│   ├── app/                     # App Router pages and API routes
│   │   ├── review/              # Single document review page
│   │   ├── batch/               # Batch processing dashboard
│   │   ├── settings/            # User settings
│   │   ├── confidential-ai/     # Attestation info page
│   │   ├── auth/                # Auth callback
│   │   ├── sign-in/             # Sign-in page
│   │   └── api/                 # API routes (see below)
│   ├── components/              # React components
│   │   ├── ui/                  # shadcn/ui primitives
│   │   └── *.tsx                # Feature components
│   ├── hooks/                   # React hooks
│   ├── lib/                     # Core logic
│   │   ├── atlas-client.ts      # aTLS connection via Atlas WASM
│   │   ├── analysis-client.ts   # Streaming analysis via vLLM
│   │   ├── billing/             # Stripe integration
│   │   ├── export/              # PDF, DOCX, CSV export engines
│   │   ├── types/               # Domain type definitions
│   │   ├── supabase/            # Supabase client helpers
│   │   └── test-mode.ts         # Attestation test mode guard
│   ├── tests/                   # Test suites
│   │   ├── unit/                # Vitest (~250 tests)
│   │   ├── e2e/                 # Playwright (~31 tests)
│   │   └── fixtures/            # Sample PDF/DOCX files
│   └── supabase/                # SQL schema + RLS policies
│
├── cvm/                         # Confidential Virtual Machine
│   ├── shade.yml                # Shade framework config (THE source of truth)
│   ├── docker-compose.app.yml   # App service definition (vllm only)
│   ├── docker-compose.yml       # GENERATED — shade build output + EKM additions
│   ├── docker-compose.dev.override.yml   # Dev overrides (mock vLLM, dev secrets)
│   ├── docker-compose.hs.override.yml    # Hyperstack GPU overrides
│   ├── Makefile                 # Dev workflow shortcuts
│   ├── test_cvm.py              # Integration test suite
│   └── SHADE_MIGRATION_NOTES.md # Shade framework notes and workarounds
│
├── monitoring/                  # Prometheus + Grafana
│   ├── docker-compose.yml       # Monitoring stack compose
│   ├── prometheus/              # Prometheus config templates
│   ├── grafana/                 # Dashboard templates + provisioning
│   ├── bench/                   # Benchmarking scripts
│   └── tests/                   # Monitoring integration tests
│
├── scripts/                     # Deployment and utility scripts
│   ├── deploy-cvm.sh            # CVM deployment automation
│   ├── generate-policy.sh       # Attestation policy generation
│   ├── calc_rtmr3.py            # RTMR3 calculation utility
│   ├── fetch_raw_quote.py       # Raw TDX quote fetcher
│   └── test_rtmr3_consistency.py  # RTMR3 consistency tests
│
├── docs/                        # Documentation
│   ├── DEVELOPER_GUIDE.md       # This file
│   └── plans/                   # Implementation plans
│
├── CLAUDE.md                    # AI assistant guidance (root)
├── DEPLOYMENT.md                # Production deployment procedures
└── README.md                    # Project overview
```

---

## Local Development Setup

### Prerequisites

| Tool | Version | Purpose |
|------|---------|---------|
| Node.js | 22+ | Frontend runtime |
| pnpm | 10.15.1 (pinned) | Package manager (`corepack enable && corepack prepare`) |
| Python | 3.11+ | CVM tests, scripts, Shade CLI |
| Docker | Latest with compose | CVM service orchestration |
| Shade CLI | v0.1.0 | CVM infrastructure generation |

### Install Shade CLI

```bash
pip install git+https://github.com/concrete-security/shade.git
shade --version   # Should show 0.1.0
```

> **Note:** On macOS with "externally managed" Python, use a venv:
> ```bash
> python3 -m venv ~/.shade-venv
> source ~/.shade-venv/bin/activate
> pip install git+https://github.com/concrete-security/shade.git
> ```

### Frontend setup

```bash
cd frontend
pnpm install
cp .env.production.example .env.local
```

Edit `.env.local`:
```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
FORM_TOKEN_SECRET=any-string-at-least-32-chars-for-dev
NEXT_PUBLIC_ATTESTATION_TEST_MODE=true    # Skip real DCAP for local dev
```

Then: `pnpm dev` → http://localhost:3000

### CVM setup (local)

```bash
cd cvm
cp .env_example .env    # Fill in AUTH_SERVICE_TOKEN, EKM_SHARED_SECRET
make dev-up             # Starts mock vLLM + Shade infrastructure services
```

This uses `docker-compose.dev.override.yml` which:
- Replaces real vLLM (needs GPU) with a FastAPI mock
- Sets `DEV_MODE=true` for nginx (self-signed certs)
- Uses hardcoded dev secrets for EKM and auth

### Monitoring setup

```bash
cd monitoring
cp .env_example .env    # Fill in ADMIN_USER, ADMIN_PASSWORD, VLLM_TARGET
make docker-up          # Prometheus + Grafana
```

---

## Frontend (Next.js)

### Architecture

The frontend is a Next.js 16 App Router application. Key architectural patterns:

#### aTLS fetch injection

The Atlas WASM library establishes an attested TLS connection and produces a `fetch`-compatible function. This is passed as a parameter instead of using global `fetch`:

```typescript
// lib/atlas-client.ts creates the attested connection
const { fetch: attestedFetch } = await createAtlasClient(config);

// lib/analysis-client.ts uses it for inference
await analyze(text, attestedFetch);  // NOT global fetch
```

In test mode (`NEXT_PUBLIC_ATTESTATION_TEST_MODE=true`), regular `fetch` is used. Test mode is guarded by `NODE_ENV !== "production"` in `lib/test-mode.ts`.

#### Attestation lifecycle

`hooks/use-attestation.ts` manages the full attestation flow:
1. Load Atlas WASM → connect via WebSocket proxy → TEE
2. Verify TDX quote client-side (DCAP via `@phala/dcap-qvl-web`)
3. Expose `{ attestation, isVerified, retry }`
4. All upload/analysis UI gated on `isVerified`

#### Analysis streaming

`lib/analysis-client.ts` sends text to `/v1/chat/completions` via the attested fetch, parses streaming SSE into:
- `clauses: AnalyzedClause[]` — each with `id`, `title`, `originalText`, `riskLevel`, `explanation`, optional `redline`
- `summary: string` — markdown risk overview

#### Billing flow

```
Free tier (3 docs) → SubscriptionGate blocks → Stripe Checkout → Webhook updates Supabase
```

- `lib/billing/constants.ts` — `FREE_TIER_LIMIT = 3`
- `hooks/use-subscription.ts` — reads `user_usage` from Supabase
- `components/subscription-gate.tsx` — wraps upload UI
- Stripe webhook: `client_reference_id` (Supabase user ID) for user lookup

#### Export engines (all client-side)

All export happens in the browser — no server involvement:
- `lib/export/pdf-report.ts` — jsPDF + autotable
- `lib/export/docx-clean.ts` — accepted redlines applied
- `lib/export/docx-redlined.ts` — track-changes style
- `lib/export/batch-export.ts` — CSV + ZIP for batch results

### API Routes

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/form-token` | POST | Generate HMAC form token (anti-bot) |
| `/api/billing` | POST | Create Stripe checkout session |
| `/api/billing/webhook` | POST | Stripe webhook handler |
| `/api/account/delete` | DELETE | GDPR account deletion |
| `/api/feedback` | POST | User feedback submission |
| `/api/example-docs/[id]` | GET | Serve example documents |

### Pages

| Route | Description |
|-------|-------------|
| `/` | Landing page |
| `/review` | Single document upload, analysis, redline review, export |
| `/batch` | Multi-document batch processing dashboard |
| `/settings` | User account settings |
| `/confidential-ai` | Attestation information and evidence |
| `/sign-in` | Authentication page |
| `/auth/callback` | Supabase auth callback |

### Type system

All domain types live in `lib/types/`:

| File | Key types |
|------|-----------|
| `analysis.ts` | `AnalysisResult`, `AnalyzedClause`, `RedlineDecision`, `RiskLevel` |
| `attestation.ts` | `AttestationState`, `AttestationResult` |
| `batch.ts` | `BatchItem`, `BatchStatus` |
| `document.ts` | `ParsedDocument` |
| `export.ts` | Export option types |

### Testing

#### Unit tests (Vitest)

```bash
pnpm test:unit                              # Run all
pnpm test:unit -- tests/unit/file.test.ts   # Run one file
```

- Located in `tests/unit/`, mirrors source structure
- Mock Supabase: `vi.mock("@/lib/supabase/route-handler")`
- Mock Stripe: `vi.mock("@/lib/billing/stripe-client")`
- Mock Atlas WASM: `vi.mock("@concrete-security/atlas-wasm")` with `{ default: vi.fn(async () => ({})), AtlsHttp: { connect: vi.fn() } }`
- `@testing-library/react` for component tests
- Coverage: `test-results/unit/coverage`
- Requires `FORM_TOKEN_SECRET` env var

#### E2E tests (Playwright)

```bash
pnpm test:e2e                                      # Run all
pnpm test:e2e -- tests/e2e/file.spec.ts --headed   # Run one, visible browser
```

- Located in `tests/e2e/`
- Shared helpers in `tests/e2e/helpers/mocks.ts`:
  - `mockSupabaseAuth`, `mockAttestation`, `mockAnalysisEndpoint`
  - `buildAnalysisStreamBody`, `uploadFileViaInput`
- Mock provider URL: `https://e2e-vllm.test` (Playwright can't intercept localhost)
- Set `NEXT_PUBLIC_ATTESTATION_TEST_MODE=true`
- Accessibility tests use `@axe-core/playwright`

### Code style

- TypeScript strict mode, `@/*` path alias (maps to project root)
- 2-space indentation, double quotes
- Kebab-case filenames (`document-upload.tsx`), PascalCase components
- Tailwind utility classes; CSS variables in `styles/globals.css`
- Prefer existing shadcn/ui components from `components/ui/`
- `rehype-sanitize` on all markdown rendering (XSS prevention)

---

## CVM Services (Shade Framework)

### What is Shade?

[Shade](https://github.com/concrete-security/shade) is Concrete Security's CVM framework. It generates Docker Compose infrastructure for Confidential Virtual Machines from a declarative YAML config. You define your app service and routing rules; Shade generates nginx, attestation, and auth services.

### How it works

```
shade.yml (config) + docker-compose.app.yml (your app)
    → shade build → docker-compose.yml (complete stack)
```

The generated `docker-compose.yml` contains:
1. **Your app service** (vllm) — from `docker-compose.app.yml`
2. **nginx-cert-manager** — TLS, Let's Encrypt, CORS, EKM, reverse proxy (Shade image)
3. **attestation-service** — TDX quote generation via dstack_sdk (Shade image)
4. **auth-service** — Bearer token authentication (Shade image)

### File responsibilities

| File | Role | Edit? |
|------|------|-------|
| `shade.yml` | Domain, routes, CORS, auth config | **Yes** — this is the source of truth |
| `docker-compose.app.yml` | vLLM service definition | **Yes** — your app services |
| `docker-compose.yml` | Generated complete stack | **No** — regenerate via `shade build` |
| `docker-compose.dev.override.yml` | Dev mode overrides | **Yes** — mock vLLM, dev secrets |
| `docker-compose.hs.override.yml` | Hyperstack GPU config | **Yes** — GPU passthrough |

### Network architecture

```
┌─────────────────────────────────────────────────────────┐
│ CVM Host                                                │
│                                                         │
│  Internet :443 ──► nginx-cert-manager                   │
│                    ├── /health         (framework)       │
│                    ├── /tdx_quote ──► attestation :8080  │
│                    ├── /_auth     ──► auth-service :8081 │
│                    ├── /metrics   ──► vllm :8000 (auth)  │
│                    └── /          ──► vllm :8000         │
│                                                         │
│  Networks:                                              │
│    proxy       ── vllm + nginx                          │
│    attestation ── nginx + attestation-service            │
│    auth        ── nginx + auth-service                   │
└─────────────────────────────────────────────────────────┘
```

Three isolated Docker networks:
- **proxy** — nginx ↔ app services (vllm)
- **attestation** — nginx ↔ attestation-service (isolated)
- **auth** — nginx ↔ auth-service (isolated)

User services can only join the `proxy` network. The `attestation` and `auth` networks are framework-internal.

### Reserved framework paths

These paths are handled by Shade infrastructure and **cannot** be overridden:
- `/health` — nginx health check
- `/tdx_quote` — TDX attestation quote generation
- `/_auth` — auth subrequest endpoint
- `/debug/ekm` — EKM debugging (dev mode only)

### shade.yml explained

```yaml
app:
  name: vllm                          # Must match a service in docker-compose.app.yml

services:
  vllm:
    networks: [proxy]                  # App joins the proxy network

cvm:
  domain: vllm.concrete-security.com  # Production domain (Let's Encrypt cert)
  cors:
    origins:                           # Regex patterns for CORS
      - "^https?://.*\\.concrete-security\\.com$"
      - "^https?://.*\\.vercel\\.app$"
  routes:
    - path: /metrics                   # Auth-protected metrics endpoint
      port: 8000
      auth_required: true
    - path: /                          # Catch-all to vLLM
      port: 8000

plugins:
  auth:
    enabled: true                      # Enables auth-service + /_auth
```

### EKM workaround

Shade v0.1.0 does **not** pass `EKM_SHARED_SECRET` to cert-manager or attestation-service in the generated compose. The EKM module is built into the cert-manager image, but the secret must be manually added to `docker-compose.yml` after generation:

```yaml
services:
  nginx-cert-manager:
    environment:
      - EKM_SHARED_SECRET=${EKM_SHARED_SECRET}
  attestation-service:
    environment:
      - EKM_SHARED_SECRET=${EKM_SHARED_SECRET}
```

This is currently done manually in the checked-in `docker-compose.yml`. See `SHADE_MIGRATION_NOTES.md` for details.

### Regenerating the compose

```bash
cd cvm
shade build -c shade.yml -f docker-compose.app.yml -o docker-compose.yml
```

**After regenerating**, you must re-add the `EKM_SHARED_SECRET` lines to cert-manager and attestation-service. This is the one manual step until Shade adds native EKM support.

### Environment variables

| Variable | Service | Description |
|----------|---------|-------------|
| `EKM_SHARED_SECRET` | cert-manager, attestation | HMAC key for EKM channel binding |
| `AUTH_SERVICE_TOKEN` | auth-service | Bearer token for `/metrics` access |
| `NO_TDX` | attestation-service | Set `true` for dev without TDX hardware |
| `DOMAIN` | cert-manager | Production domain |
| `DEV_MODE` | cert-manager | `true` for self-signed certs |

### Development workflow

```bash
cd cvm

# Start dev stack (mock vLLM, dev secrets)
make dev-up

# Run all integration tests
make test-all

# Run in "production mode" (stricter tests)
DEV=false make test-all

# Stop
make dev-down

# Full workflow: start → wait → test → stop
make dev-full
```

### Shade framework images (v0.1.0)

| Image | Tag |
|-------|-----|
| `ghcr.io/concrete-security/shade-cert-manager` | `sha-c38d373` |
| `ghcr.io/concrete-security/shade-attestation-service` | `sha-b969eac` |
| `ghcr.io/concrete-security/shade-auth-service` | `sha-b969eac` |

Images are pinned by tag (derived from Shade framework version). Updating Shade will update these tags.

---

## Monitoring Stack

The `monitoring/` directory provides Prometheus + Grafana for vLLM observability.

### Setup

```bash
cd monitoring
cp .env_example .env   # Set ADMIN_USER, ADMIN_PASSWORD, VLLM_TARGET, VLLM_METRICS_AUTH_TOKEN
make docker-up
```

### Dashboards

Two Grafana dashboards:
- **User overview** — TTFT, end-to-end latency, queue waiting time, running requests
- **Machine overview** — GPU usage, memory/CPU workload, running/waiting requests

### How it connects to CVM

Prometheus scrapes the CVM's `/metrics` endpoint (proxied through nginx). The `/metrics` route is auth-protected — Prometheus must send the `AUTH_SERVICE_TOKEN` as a bearer token.

---

## Scripts and Utilities

### `scripts/deploy-cvm.sh`

Deploys CVM services to production:
1. Regenerates `docker-compose.yml` via Shade
2. Deploys via `docker compose up -d`

```bash
./scripts/deploy-cvm.sh              # Full deploy
./scripts/deploy-cvm.sh --skip-build # Skip Shade regeneration
./scripts/deploy-cvm.sh --dry-run    # Print without executing
```

### `scripts/generate-policy.sh`

Generates attestation policy from a running CVM:
1. Fetches live TDX quote
2. Extracts MRTD, RTMR0-2
3. Computes RTMR3 via `calc_rtmr3.py`
4. Reads Docker image digests
5. Writes `cvm/clearcontract-policy.json`

```bash
./scripts/generate-policy.sh
./scripts/generate-policy.sh --attestation-url https://custom-host/tdx_quote
```

### `scripts/calc_rtmr3.py`

Calculates RTMR3 (Runtime Measurement Register 3) from a live attestation quote. Used for independent verification of the policy.

```bash
python3 scripts/calc_rtmr3.py by-tee \
  --attestation-url https://vllm.concrete-security.com/tdx_quote \
  --show-components
```

---

## Security Architecture

### Trust model

The security guarantee is: **No one — not the server operator, not the cloud provider, not even Concrete Security — can access the plaintext of user documents.**

This is achieved through:

1. **Intel TDX** — Hardware-level memory encryption and isolation. The CVM runs inside a Trusted Domain, with its memory encrypted by the CPU. Even the hypervisor cannot read it.

2. **DCAP attestation** — The client verifies a cryptographic quote from the CPU that proves the CVM is running the expected code. This is verified **client-side** in the browser — no server trust required.

3. **aTLS (Atlas)** — Attested TLS. The TLS connection is established only after attestation verification, and EKM (Exported Keying Material) binds the TLS session to the attestation quote.

4. **Zero retention** — Document text exists only in browser memory and TEE memory. No server-side logs, no database writes, no Stripe metadata.

### Security invariants

These must hold at all times:

| # | Invariant | Where enforced |
|---|-----------|----------------|
| 1 | Plaintext only in browser + TEE | No Supabase writes, no logs, no Stripe metadata |
| 2 | Attestation gates data | `isVerified` gates all uploads in `use-attestation.ts` |
| 3 | No auto-accept redlines | `use-redline-decisions.ts` defaults all to `"pending"` |
| 4 | Zero retention | TEE memory cleared; batch localStorage strips `originalText` |
| 5 | Attestation failure blocks uploads | UI disables file inputs when attestation fails |
| 6 | Test mode production guard | `lib/test-mode.ts` checks `NODE_ENV !== "production"` |
| 7 | XSS prevention | `rehype-sanitize` on all model output markdown |

### EKM channel binding

EKM (RFC 9266) binds the TLS session to the attestation:
- nginx extracts TLS Exported Keying Material
- Signs it with `EKM_SHARED_SECRET` (HMAC-SHA256)
- Attestation service verifies the binding
- Prevents MITM attacks even if TLS is terminated outside the TEE

---

## Deployment

See [DEPLOYMENT.md](../DEPLOYMENT.md) for step-by-step production deployment.

### Quick summary

```bash
# 1. Deploy CVM
./scripts/deploy-cvm.sh

# 2. Generate attestation policy
./scripts/generate-policy.sh

# 3. Deploy frontend (auto from main, or manual)
cd frontend && vercel --prod
```

### Infrastructure portability

The CVM is not tied to Phala Cloud. It runs on any TDX-capable infrastructure:
- **Phala Cloud** — current production
- **Any TDX bare metal** — self-hosted
- **Zama infrastructure** — planned (linked to Atlas)

Switching providers: update `CVM_HOST` env var and DNS.

---

## Common Tasks

### Add a new route to the CVM

1. Edit `cvm/shade.yml` — add a route under `cvm.routes`
2. Regenerate: `shade build -c shade.yml -f docker-compose.app.yml -o docker-compose.yml`
3. Re-add EKM_SHARED_SECRET lines (until Shade supports it natively)
4. Test: `make dev-up && make test-all`

### Update vLLM model or config

Edit `cvm/docker-compose.app.yml` — change the `image` digest or `command` flags. Then regenerate the compose.

### Add a new frontend page

1. Create directory under `frontend/app/your-page/`
2. Add `page.tsx`
3. Use existing hooks (`use-attestation`, `use-subscription`) as needed
4. Add E2E test in `tests/e2e/`

### Update Shade framework version

1. `pip install --upgrade git+https://github.com/concrete-security/shade.git`
2. Check `shade --version` for new image tags
3. Regenerate compose: `shade build -c shade.yml -f docker-compose.app.yml -o docker-compose.yml`
4. Re-add EKM_SHARED_SECRET lines
5. Update image tags in `SHADE_MIGRATION_NOTES.md`
6. Run full test suite

### Regenerate attestation policy

Required after any CVM change (image update, config change, CA cert rotation):

```bash
./scripts/generate-policy.sh
```

Verify independently:
```bash
python3 scripts/calc_rtmr3.py by-tee \
  --attestation-url https://vllm.concrete-security.com/tdx_quote \
  --show-components
```

---

## Troubleshooting

### Frontend

| Problem | Fix |
|---------|-----|
| `FORM_TOKEN_SECRET` missing | Set in `.env.local` (any string, 32+ chars) |
| Attestation shows "Not Verified" | Set `NEXT_PUBLIC_ATTESTATION_TEST_MODE=true` for local dev |
| E2E tests fail to intercept requests | Mock URL must be `https://e2e-vllm.test`, not localhost |
| Unit tests fail | Run `FORM_TOKEN_SECRET=test pnpm test:unit` |

### CVM

| Problem | Fix |
|---------|-----|
| `shade: command not found` | Install: `pip install git+https://github.com/concrete-security/shade.git` |
| Docker compose errors after shade build | Re-add EKM_SHARED_SECRET lines to nginx-cert-manager and attestation-service |
| GPU not available in dev | Dev override uses `runtime: runc` with mock vLLM — no GPU needed |
| vLLM takes 90 minutes to start | Expected for gpt-oss-120b. Healthcheck `start_interval: 1h30m` is configured |
| RTMR3 mismatch | CVM state changed — redeploy and regenerate policy |

### General

| Problem | Fix |
|---------|-----|
| Stale compose file | Run `shade build -c shade.yml -f docker-compose.app.yml -o docker-compose.yml` |
| Tests pass locally but fail in CI | Check env vars — CI needs `FORM_TOKEN_SECRET`, correct Node version |
| EKM channel binding fails | Verify `EKM_SHARED_SECRET` is identical in `.env` and compose file |

---

## Key Decisions and Trade-offs

### Why Shade framework?

Before Shade, infrastructure services (nginx, attestation, auth) were hand-maintained Dockerfiles with custom build pipelines. Shade provides:
- Declarative config (one YAML file)
- Pre-built, versioned images for all infrastructure
- Consistent CVM setup across projects
- Portable across TDX providers

**Trade-off:** Shade v0.1.0 doesn't support EKM_SHARED_SECRET natively, requiring a manual workaround.

### Why client-side DCAP verification?

The browser verifies the TDX attestation quote directly using `@phala/dcap-qvl-web`. This eliminates trust in any server-side verification service. The user doesn't need to trust our backend — the browser cryptographically verifies the TEE.

### Why client-side exports?

All document export (PDF, DOCX, CSV) happens in the browser. This maintains the zero-retention guarantee — document content never touches our servers, even for export.

### Why Supabase?

Supabase provides auth (email/password, magic links) and a Postgres database with Row-Level Security. It handles:
- User authentication
- Usage tracking (`user_usage` table)
- Audit logging
- Account deletion (GDPR)

**Critical:** Supabase never receives document content. It only stores user accounts and usage counts.

### Why separate from clearcontract-model-serving?

The `clearcontract-model-serving` repository handles model training and image building. This repository (`clearcontract`) is the application layer — it consumes the vLLM image by digest reference. The separation keeps model operations (weights, training, evaluation) isolated from application logic.

### Performance baselines

| Metric | Expected | Notes |
|--------|----------|-------|
| Generation throughput | ~200 tokens/sec | gpt-oss-120b on single GPU |
| TEE cost premium | None | Intel TDX built into standard NVIDIA hardware |
| Model load time | Up to 90 min | Initial cold start |
| Max context length | 131,072 tokens | Configured via `--max-model-len` |
