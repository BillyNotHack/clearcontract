# ClearContract

AI-powered legal document analysis running inside a hardware-isolated enclave. ClearContract lets attorneys upload contracts, receive clause-by-clause risk analysis, accept or reject AI-suggested redlines, and export clean or redlined documents — all while guaranteeing that plaintext never leaves the browser and the TEE.

## How it works

```
Browser (React 19)             Internet              Phala Cloud CVM
+---------------------+                         +---------------------+
| Upload PDF/DOCX     |  aTLS (Atlas WASM)       | nginx + EKM         |
| Parse to text        | ──────────────────────> | auth-service         |
| Display analysis     |  DCAP-verified channel   | attestation-service  |
| Accept/reject redlines|                        | vLLM (legal model)   |
| Export PDF/DOCX/CSV  |  <────────────────────  | Intel TDX TEE        |
+---------------------+                         +---------------------+
        |                                               |
   Supabase Auth                              Prometheus + Grafana
   Stripe Billing                             (monitoring stack)
```

1. **Attestation first** — The browser establishes an aTLS connection to the CVM and verifies the TDX attestation quote client-side (DCAP). No data leaves the browser until the enclave is verified.
2. **Zero-trust analysis** — Contract text is sent over the attested channel to vLLM running inside the TEE. The model produces a structured risk analysis with clause-level redlines.
3. **Attorney decides** — Every redline requires an explicit accept/reject/modify decision. The AI never auto-accepts changes.
4. **Zero retention** — No document content is stored on any server. Processing happens in TEE memory only.

## Repository structure

```
clearcontract/
├── frontend/          # Next.js 16 (React 19, TypeScript, Tailwind, shadcn/ui)
│   ├── app/           # Route tree: landing, review, batch, settings, auth, API
│   ├── components/    # UI components (review layout, attestation, billing gate, exports)
│   ├── hooks/         # React hooks (attestation, analysis, batch, subscription)
│   ├── lib/           # Core logic (Atlas aTLS client, analysis, billing, exports)
│   ├── tests/         # Vitest unit tests + Playwright E2E
│   └── supabase/      # SQL schema, RLS policies
├── cvm/               # Confidential VM services (Shade framework)
│   ├── shade.yml              # Shade CVM config (domain, routes, TLS, auth, CORS)
│   ├── docker-compose.app.yml # App-only services (vllm) — Shade merges with infra
│   └── docker-compose.yml     # Generated compose (Shade infra + app services)
├── monitoring/        # Prometheus + Grafana for vLLM metrics
├── scripts/           # Deployment and TDX utility scripts
├── docs/              # Architecture diagrams
├── DEPLOYMENT.md      # Full production deployment guide
└── CLAUDE.md          # Development guide for Claude Code
```

## Quick start

### Prerequisites

- Node.js 22+, pnpm 10.15.1
- Supabase project (auth + database)
- Python 3.11+ (for CVM services)
- Docker with compose support (for CVM local dev)
- [Shade CLI](https://github.com/concrete-security/shade) v0.1.0 (for CVM infrastructure generation)

### Frontend

```bash
cd frontend
pnpm install
cp .env.production.example .env.local    # Fill in Supabase keys, FORM_TOKEN_SECRET, etc.
pnpm dev                                 # http://localhost:3000
```

### CVM services (local development)

```bash
cd cvm
cp .env_example .env                     # Fill in AUTH_SERVICE_TOKEN, EKM_SHARED_SECRET
make dev-up                              # Starts all services via docker-compose
```

### Monitoring

```bash
cd monitoring
cp .env_example .env                     # Fill in Grafana credentials, vLLM target
make docker-up                           # Prometheus + Grafana
```

## Testing

```bash
# Frontend
cd frontend
pnpm lint                    # ESLint
pnpm test:unit               # Vitest (~250 test cases)
pnpm test:e2e                # Playwright (~31 tests, requires dev server)
make test                    # Full suite with required env vars

# CVM
cd cvm
make test-all                # Integration tests against docker-compose stack
```

## Key features

- **Single document review** — Upload PDF/DOCX, receive clause-by-clause risk analysis, accept/reject/modify redlines
- **Batch processing** — Queue multiple documents for sequential analysis with progress tracking
- **Export engine** — Download results as PDF report, clean DOCX, redlined DOCX, or CSV
- **Hardware attestation** — Intel TDX DCAP verification in-browser via Atlas WASM
- **Billing** — Stripe integration with free tier (3 docs), per-document ($29), and unlimited ($499/mo) plans
- **Accessibility** — Keyboard navigation, ARIA labels, axe-core zero critical/serious violations

### Alternative interfaces

- **[Private OpenCode](https://github.com/concrete-security/private-opencode)** — TUI coding agent with aTLS. Connects directly to TEE-hosted models via aTLS (no browser required). Can be pointed at the same CVM endpoint for programmatic/CLI access. Note: compatibility with ClearContract's specific attestation policy has not yet been verified.

## Security invariants

1. Plaintext only exists in browser memory and TEE memory
2. No data is sent before attestation verification succeeds
3. Redlines are never auto-accepted — attorney must decide each one
4. Zero document retention on any server
5. Attestation failure disables all upload controls
6. Attorney disclaimer is always visible

## Documentation

| Document | Audience |
|----------|----------|
| [Developer Guide](docs/DEVELOPER_GUIDE.md) | Developers taking over the codebase — architecture, patterns, workflows |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Operators deploying to production — step-by-step procedures |
| [frontend/CLAUDE.md](frontend/CLAUDE.md) | AI assistant context for frontend development |
| [cvm/README.md](cvm/README.md) | CVM architecture and Shade framework reference |
| [cvm/SHADE_MIGRATION_NOTES.md](cvm/SHADE_MIGRATION_NOTES.md) | Shade framework prerequisites and workarounds |

## Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind 3.4, shadcn/ui |
| Auth | Supabase (email/password, magic links, RLS) |
| Billing | Stripe (checkout sessions, webhooks) |
| Attestation | Atlas WASM (aTLS), Intel TDX DCAP, dstack_sdk |
| Inference | vLLM inside Phala Cloud CVM |
| Monitoring | Prometheus + Grafana |
| CI/CD | Vercel (frontend), GHCR + Phala Cloud (CVM) |
