# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

ClearContract is a Confidential AI platform—a production system that routes sensitive documents into trusted execution environments (TEEs) for processing. It combines a Next.js frontend, Python backend services running in Confidential Virtual Machines (CVMs) on Phala Cloud, and a monitoring stack.

## Repository Structure

```
clearcontract/
├── frontend/          # Next.js 16 app (React 19, TypeScript, Tailwind, shadcn/ui)
│   ├── app/           # Route tree: landing, review, batch, settings, auth, API
│   ├── components/    # UI: review layout, attestation, billing gate, exports, batch
│   ├── hooks/         # attestation, analysis, batch, subscription, redline decisions
│   ├── lib/           # Atlas aTLS client, analysis, billing, exports, types, security
│   ├── tests/         # Vitest unit (~250 cases) + Playwright E2E (~31 tests)
│   └── supabase/      # SQL schema, user_usage table, RLS policies
├── cvm/               # Confidential VM services (Shade framework)
│   ├── shade.yml              # Shade CVM config (domain, routes, TLS, auth, CORS)
│   ├── docker-compose.app.yml # App-only services (vllm) — Shade merges with infra
│   └── docker-compose.yml     # Generated compose (Shade infra + app services)
├── monitoring/        # Prometheus + Grafana for vLLM metrics
├── scripts/           # Deployment (deploy-cvm.sh, generate-policy.sh) + TDX utilities
├── docs/              # Architecture diagrams + developer guide
├── DEPLOYMENT.md      # Full production deployment guide
└── CLAUDE.md          # This file
```

## Build & Development Commands

### Frontend (Next.js)

```bash
cd frontend
pnpm install              # Install dependencies (pnpm 10.15.1 pinned)
pnpm dev                  # Dev server on :3000
pnpm build                # Production build
pnpm lint                 # ESLint
pnpm test:unit            # Vitest unit tests
pnpm test:e2e             # Playwright E2E tests
make test                 # Full test suite with required env vars
```

Single test file: `pnpm test:unit -- path/to/file.test.ts`
Debug E2E: `pnpm test:e2e -- --headed`

### CVM Services (Python)

```bash
cd cvm
make dev-up               # Start all services (docker-compose with dev overrides)
make dev-down             # Stop services
make test-all             # Full integration test suite
DEV=false make test-all   # Test in production mode
```

CVM infrastructure services (cert-manager, attestation, auth) are provided by the
[Shade framework](https://github.com/concrete-security/shade) v0.1.0. To regenerate the
compose from config: `cd cvm && shade build -c shade.yml -f docker-compose.app.yml -o docker-compose.yml`

**Important:** After regenerating, re-add `EKM_SHARED_SECRET=${EKM_SHARED_SECRET}` to
`nginx-cert-manager` and `attestation-service` in `docker-compose.yml` (Shade v0.1.0 doesn't
generate this). See `cvm/SHADE_MIGRATION_NOTES.md` for details.

### Monitoring Stack

```bash
cd monitoring
make docker-up            # Start Prometheus + Grafana
make docker-stop          # Stop and clean configs
```

## Architecture Overview

**Data flow:**
1. User submits prompt/docs via frontend
2. Frontend connects through the proxy to the TEE server using aTLS (https://github.com/concrete-security/atlas)
3. Request routed through nginx (TLS termination + EKM channel binding)
4. Attestation service generates TDX quotes via dstack_sdk
5. Frontend verifies TDX attestation locally (DCAP QVL in-browser via `@phala/dcap-qvl-web`)
6. vLLM processes request inside TEE
7. Response streams back; Prometheus scrapes metrics

**Key security mechanisms:**
- Intel TDX attestation with DCAP verification (client-side, no server trust required)
- EKM channel binding (RFC 9266) with HMAC-SHA256 for TLS security
- Supabase RLS for database access control
- HMAC-signed form tokens for anti-bot protection

## Code Style

### Frontend
- TypeScript strict mode with `@/*` path alias
- 2-space indentation, double quotes (Next.js/Prettier defaults)
- Kebab-case filenames, PascalCase components
- Tailwind utility classes; CSS variables in `styles/globals.css`

### Python (CVM services)
- Python 3.11+, managed with `uv`
- Ruff for linting/formatting (line-length=100, 4-space indent, double quotes)
- Google docstring convention

## Commit Convention

Use Conventional Commits: `feat(frontend): ...`, `fix(auth): ...`, `chore(cvm): ...`

## Key Environment Variables

### Frontend
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` — Supabase auth
- `FORM_TOKEN_SECRET` — HMAC key for form tokens
- `NEXT_PUBLIC_ATTESTATION_BASE_URL` — Attestation service URL
- `NEXT_PUBLIC_VLLM_BASE_URL`, `NEXT_PUBLIC_VLLM_MODEL` — Default provider settings
- `NEXT_PUBLIC_ATLAS_PROXY_URL` — Atlas aTLS proxy WebSocket URL
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` — Stripe billing (server-side only)
- `STRIPE_PRICE_ID_PER_DOC`, `STRIPE_PRICE_ID_UNLIMITED` — Stripe price IDs
- `NEXT_PUBLIC_ATTESTATION_TEST_MODE` — Skip DCAP verification in dev/test (guarded by `NODE_ENV !== "production"`)

### CVM
- `EKM_SHARED_SECRET` — HMAC key for EKM header validation (must match nginx and attestation service)
- `AUTH_SERVICE_TOKEN` — Bearer token for auth service
- `NO_TDX=true` — Development mode without TDX hardware

## Testing Notes

- Frontend tests require `FORM_TOKEN_SECRET` env var
- E2E tests use `NEXT_PUBLIC_ATTESTATION_TEST_MODE=true` to skip real DCAP verification
- CVM tests run against docker-compose stack; use `--dev` flag for development mode endpoints

## Security Invariants

These must hold at all times — any change that breaks them is a critical bug:

1. **Plaintext only in browser + TEE** — no document content in Supabase, Stripe, Vercel logs, or server-side storage
2. **Attestation gates data** — no data sent before DCAP verification succeeds; `isVerified` gates all uploads
3. **No auto-accept redlines** — every redline defaults to `"pending"`; attorney must explicitly decide
4. **Zero retention** — TEE memory cleared after session; batch localStorage strips `originalText`
5. **Attestation failure blocks uploads** — UI disables all file inputs when attestation fails
6. **Test mode production guard** — `ATTESTATION_TEST_MODE` checks `NODE_ENV !== "production"` in `lib/test-mode.ts`

## Shade Framework (CVM)

The CVM uses the [Shade framework](https://github.com/concrete-security/shade) to generate infrastructure services. Key concepts:

- **`shade.yml`** is the source of truth for domain, routes, CORS, and auth config
- **`docker-compose.app.yml`** defines only the app service (vllm)
- **`docker-compose.yml`** is generated — do NOT edit manually (except EKM workaround)
- **Reserved paths:** `/health`, `/tdx_quote`, `/_auth`, `/debug/ekm` — framework-managed
- **Networks:** `proxy` (app services), `attestation` (internal), `auth` (internal)
- **Install:** `pip install git+https://github.com/concrete-security/shade.git`

See [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) for comprehensive architecture documentation.

## Workflow

- Use the nearest `CLAUDE.md` when editing `frontend/` or `cvm/` — they have subproject-specific instructions.
- Prefer changes that are locally verifiable with the listed test/lint/build commands.
- Run relevant checks after edits before finishing.
- Add or update tests for behavior changes.
- Keep changes local to the touched subproject; do not mix unrelated frontend/CVM/monitoring edits.
- See [DEPLOYMENT.md](DEPLOYMENT.md) for production deployment procedures.

## Safety

- Never commit secrets; use existing `.env.example` / `.env_example` templates.
- Do not run destructive commands unless explicitly requested.
- Treat auth, attestation, TLS, token, and certificate flows as sensitive.
- Do not run production deployment workflows unless explicitly requested.

## Deployment

- **Frontend:** Vercel (auto-deploys from main)
- **CVM:** Phala Cloud (Docker images pushed to GHCR)
- **CI:** GitHub Actions for tests, builds, and deploys
