# ClearContract Production Deployment Guide

This document covers the full production deployment of ClearContract: CVM services on Phala Cloud and the Next.js frontend on Vercel.

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Architecture Overview](#architecture-overview)
3. [CVM Deployment](#cvm-deployment)
4. [Policy Generation](#policy-generation)
5. [Frontend Deployment (Vercel)](#frontend-deployment-vercel)
6. [Production Verification Checklist](#production-verification-checklist)
7. [Post-MVP Verification Checklist](#post-mvp-verification-checklist)
8. [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Accounts and Access

| Service | What you need |
|---------|---------------|
| **GHCR** | Push access to `ghcr.io/concrete-security` (authenticate with `docker login ghcr.io`) |
| **Phala Cloud** | CVM host provisioned with Intel TDX, NVIDIA GPU, and Docker Compose support |
| **Vercel** | Project linked to the `frontend/` directory; team access configured |
| **Supabase** | Production project with auth, RLS policies, and audit logging enabled |
| **Stripe** | Live-mode API keys, webhook endpoint configured, price IDs created |
| **DNS** | `vllm.concrete-security.com` pointing to the Phala CVM host |

### Tools (local machine)

- Docker with compose support
- Python 3.11+
- Shade CLI (`pip install git+https://github.com/concrete-security/shade.git`)
- `jq` (JSON processor)
- `curl`
- Vercel CLI (`npm i -g vercel`) or Vercel dashboard access
- `gh` CLI (optional, for GitHub operations)

### Secrets Inventory

Collect these before starting. **Never commit real values to the repository.**

| Variable | Where it goes | Description |
|----------|---------------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel env | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel env | Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel env | Supabase service role key (server-side only) |
| `NEXT_PUBLIC_ATLAS_PROXY_URL` | Vercel env | Atlas aTLS proxy URL |
| `FORM_TOKEN_SECRET` | Vercel env | HMAC key for form tokens (min 32 chars) |
| `STRIPE_SECRET_KEY` | Vercel env | Stripe live secret key |
| `STRIPE_WEBHOOK_SECRET` | Vercel env | Stripe webhook signing secret |
| `STRIPE_PRICE_ID_PER_DOC` | Vercel env | Stripe price ID for per-document plan |
| `STRIPE_PRICE_ID_UNLIMITED` | Vercel env | Stripe price ID for unlimited plan |
| `AUTH_SERVICE_TOKEN` | CVM `.env` | Bearer token for CVM auth service (min 32 chars) |
| `EKM_SHARED_SECRET` | CVM `.env` | HMAC key for EKM channel binding (min 32 chars) |

---

## Architecture Overview

```
                     Internet
                        |
          +-------------+-------------+
          |                           |
    Vercel (Frontend)          Phala Cloud (CVM)
    - Next.js 16               +------------------+
    - Static + SSR              | nginx-cert-mgr   |  :443
    - Supabase Auth             |   +-> vllm        |  (internal :8000)
    - Stripe Billing            |   +-> attestation |  (internal :8080)
    - Atlas WASM (aTLS)         |   +-> auth-svc    |  (internal :8081)
                                +------------------+
                                 Intel TDX TEE
```

- **Frontend** communicates with the CVM exclusively through aTLS (Atlas WASM).
- **nginx-cert-manager** terminates TLS, manages Let's Encrypt certificates, and routes to internal services.
- **attestation-service** generates TDX quotes verified client-side via DCAP.
- **auth-service** guards protected endpoints (metrics, model push) with bearer tokens.
- **vllm** runs the legal analysis model inside the TEE with no external network access.

### Deployment Portability

ClearContract's CVM can run on any TDX-capable infrastructure — Phala Cloud is the current deployment target but not a hard dependency. The Shade framework provides portability across:

- **Phala Cloud** (current production)
- **Any TDX-capable bare metal** (self-hosted)
- **Zama infrastructure** (coming — linked to Atlas)

Switching providers requires only updating the CVM_HOST and DNS configuration. The Docker images, attestation policy, and CVM configuration are infrastructure-agnostic.

---

## CVM Deployment

### Step 1: Authenticate to GHCR

```bash
echo "$GHCR_TOKEN" | docker login ghcr.io -u USERNAME --password-stdin
```

### Step 2: Set CVM environment variables

On the Phala Cloud CVM host, create or update the environment file:

```bash
# /path/to/cvm/.env (on the CVM host -- NEVER commit this file)
AUTH_SERVICE_TOKEN=<generate-a-strong-random-token>
EKM_SHARED_SECRET=<generate-a-strong-random-secret>
```

Generate strong secrets:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
```

### Step 3: Run the deployment script

From the repository root on a machine with Docker access to the CVM host:

```bash
./scripts/deploy-cvm.sh
```

The script will:

1. **Regenerate** `docker-compose.yml` from `shade.yml` + `docker-compose.app.yml` using the Shade CLI
2. **Deploy** services via `docker compose up -d`

Infrastructure services (cert-manager, attestation-service, auth-service) are provided by the [Shade framework](https://github.com/concrete-security/shade). Only the vLLM app service is defined locally.

Flags:

| Flag | Description |
|------|-------------|
| `--skip-build` | Skip Shade compose regeneration (use existing docker-compose.yml) |
| `--dry-run` | Print actions without executing |

### Step 4: Verify CVM services

```bash
# Health check
curl -sf https://vllm.concrete-security.com/health

# Attestation quote
curl -sf -X POST \
  -H "Content-Type: application/json" \
  -d '{"report_data": "0000000000000000000000000000000000000000000000000000000000000000"}' \
  https://vllm.concrete-security.com/tdx_quote | jq .success

# Model availability
curl -sf https://vllm.concrete-security.com/v1/models | jq .data[0].id
```

---

## Policy Generation

After the CVM is deployed and healthy, generate the attestation policy:

```bash
./scripts/generate-policy.sh
```

This produces `cvm/clearcontract-policy.json` with:

- TDX measurements (MRTD, RTMR0-3) from a live attestation quote
- Docker image SHA-256 digests from `docker-compose.yml`
- Model weights hash from the `/model-hash` endpoint

Options:

```bash
# Use a different attestation endpoint
./scripts/generate-policy.sh --attestation-url https://custom-host.example.com/tdx_quote

# Write to a different output file
./scripts/generate-policy.sh --output /tmp/policy.json
```

### Verify the policy

Manually compare RTMR3 against an independent calculation:

```bash
python3 scripts/calc_rtmr3.py by-tee \
  --attestation-url https://vllm.concrete-security.com/tdx_quote \
  --show-components
```

The output should match the `rtmr3` value in the generated policy file.

---

## Frontend Deployment (Vercel)

### Step 1: Set environment variables

In the Vercel dashboard (or via CLI), set all variables from `frontend/.env.production.example`:

```bash
# Via Vercel CLI
cd frontend
vercel env add NEXT_PUBLIC_SUPABASE_URL production
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production
vercel env add SUPABASE_SERVICE_ROLE_KEY production
vercel env add NEXT_PUBLIC_ATTESTATION_BASE_URL production  # https://vllm.concrete-security.com
vercel env add NEXT_PUBLIC_VLLM_BASE_URL production          # https://vllm.concrete-security.com
vercel env add NEXT_PUBLIC_VLLM_MODEL production             # openai/gpt-oss-120b
vercel env add NEXT_PUBLIC_ATLAS_PROXY_URL production
vercel env add FORM_TOKEN_SECRET production
vercel env add STRIPE_SECRET_KEY production
vercel env add STRIPE_WEBHOOK_SECRET production
vercel env add STRIPE_PRICE_ID_PER_DOC production
vercel env add STRIPE_PRICE_ID_UNLIMITED production
```

Ensure `NEXT_PUBLIC_ATTESTATION_TEST_MODE` is either unset or set to `false`.

### Step 2: Deploy

Vercel auto-deploys from the `main` branch. For manual deployment:

```bash
cd frontend
vercel --prod
```

### Step 3: Configure Stripe webhook

In the Stripe dashboard, set the webhook endpoint to:

```
https://<your-vercel-domain>/api/webhooks/stripe
```

Subscribe to these events:
- `checkout.session.completed`
- `customer.subscription.updated`
- `customer.subscription.deleted`

### Step 4: Verify frontend

1. Navigate to the production URL
2. Confirm the attestation badge shows "Enclave Verified" with a green lock
3. Sign in via Supabase auth
4. Upload a test document and verify the full flow

---

## Production Verification Checklist

Run through every item before declaring the deployment complete.

### Core Functionality

- [ ] Atlas WASM loads and initiates aTLS connection
- [ ] DCAP verification passes against production CVM
- [ ] EKM channel binding verified
- [ ] Green lock shows "Enclave Verified" with correct model hash
- [ ] Upload, analysis, review, and export works end-to-end
- [ ] TEE memory cleared after session (verified via monitoring)
- [ ] Prometheus metrics collecting from CVM
- [ ] Supabase auth working in production
- [ ] Stripe checkout working in production
- [ ] No document content in any server logs

### Infrastructure

- [ ] DNS resolves `vllm.concrete-security.com` to CVM host
- [ ] TLS certificate valid and auto-renewing (Let's Encrypt)
- [ ] HTTP-to-HTTPS redirect working
- [ ] All CVM services healthy (`/health` returns 200)
- [ ] vLLM model loaded and responding (`/v1/models`)

---

## Post-MVP Verification Checklist

### Privacy and Security

- [ ] Plaintext ONLY exists in browser memory + TEE
- [ ] Attestation failure disables all upload controls
- [ ] No document content in Supabase, Stripe, Vercel logs, or any server-side storage
- [ ] Docker images pinned by SHA-256 digest in policy file
- [ ] Model push endpoint permanently disabled after first push
- [ ] EKM channel binding working
- [ ] CORS headers restrict origins appropriately

### Compliance and Accessibility

- [ ] **NFR-C1:** Attestation evidence exportable as JSON
- [ ] **NFR-C4:** Supabase audit log enabled for auth events
- [ ] **NFR-C5:** Account deletion working
- [ ] **NFR-S9:** Supabase JWT expiry set to 24 hours
- [ ] **NFR-R6:** Batch processing resume from localStorage
- [ ] **NFR-A1:** axe-core scan passes with zero critical/serious violations
- [ ] **NFR-A2:** All interactive elements keyboard-navigable

### Performance

- [ ] vLLM responds within acceptable latency for contract analysis
- [ ] Batch processing queue handles multiple documents without timeouts
- [ ] Frontend Lighthouse score meets targets (Performance > 80, Accessibility 100)

### Performance Baselines

| Metric | Expected | Notes |
|--------|----------|-------|
| Generation throughput | ~200 tokens/sec | gpt-oss-120b on single GPU |
| TEE cost premium | None | Intel TDX built into standard NVIDIA hardware |
| Model load time | Up to 90 min | Initial cold start; healthcheck configured accordingly |
| Max context length | 131,072 tokens | Configured via `--max-model-len` |

### Compliance Notes

- **Atlas audit:** Planned for end of Q2 2026. Until audited, Atlas WASM verification is the trust anchor for aTLS connections. Monitor https://github.com/concrete-security/atlas for audit results.
- **FHE integration:** No visibility from Concrete Security. Hybrid TEE+FHE is not planned — TEE is the weaker link in such a design, so FHE would not add meaningful security.

### Private OpenCode (Optional, Unverified)

Developers can potentially use [Private OpenCode](https://github.com/concrete-security/private-opencode) as a TUI interface to the CVM. Configuration (once verified):

1. Install Private OpenCode following its README
2. Point it to the same CVM endpoint (`vllm.concrete-security.com`)
3. Use `cvm/clearcontract-policy.json` as the policy file

**Status:** Not yet verified. Private OpenCode uses direct aTLS (not the browser WebSocket proxy), so the connection path differs from the frontend.

---

## Troubleshooting

### CVM services fail to start

```bash
# Check service logs
docker compose -f cvm/docker-compose.yml logs --tail=50

# Check individual service
docker compose -f cvm/docker-compose.yml logs vllm --tail=100

# Verify GPU availability
docker run --rm --runtime=nvidia nvidia/cuda:12.0-base nvidia-smi
```

**Common causes:**
- GPU not available or driver mismatch: check `nvidia-smi` output
- Image pull failure: verify GHCR authentication
- Port conflict: check that ports 80/443 are not in use

### vLLM takes a long time to start

The vLLM container has a 90-minute `start_interval` for initial model loading. This is expected for large models. Monitor progress:

```bash
docker compose -f cvm/docker-compose.yml logs -f vllm
```

### Attestation quote fails

```bash
# Test attestation endpoint directly
curl -v -X POST \
  -H "Content-Type: application/json" \
  -d '{"report_data": "0000000000000000000000000000000000000000000000000000000000000000"}' \
  https://vllm.concrete-security.com/tdx_quote

# Check attestation service logs
docker compose -f cvm/docker-compose.yml logs attestation-service --tail=50
```

**Common causes:**
- TDX not available on host (not a Confidential VM)
- dstack socket not mounted (`/var/run/dstack.sock`)
- Attestation service crashed: restart with `docker compose restart attestation-service`

### RTMR3 mismatch between policy and live quote

This indicates the CVM state changed after the policy was generated. Possible causes:

1. **Docker images updated** without regenerating the policy
2. **docker-compose.yml modified** (changes the app ID hash)
3. **CA certificate rotated**

Fix: redeploy with `deploy-cvm.sh` and regenerate the policy with `generate-policy.sh`.

### Frontend cannot connect to CVM

1. Verify `NEXT_PUBLIC_ATTESTATION_BASE_URL` and `NEXT_PUBLIC_VLLM_BASE_URL` are set correctly in Vercel
2. Check CORS configuration: the CVM nginx must allow the Vercel domain origin
3. Verify the Atlas proxy URL is correct: `NEXT_PUBLIC_ATLAS_PROXY_URL`
4. Check browser console for aTLS handshake errors

### Stripe webhooks not working

1. Verify the webhook URL in Stripe dashboard matches your Vercel deployment
2. Check `STRIPE_WEBHOOK_SECRET` matches the signing secret shown in Stripe
3. Test with Stripe CLI: `stripe listen --forward-to https://your-domain/api/webhooks/stripe`
4. Check Vercel function logs for webhook handler errors

### TLS certificate issues

```bash
# Check certificate status
openssl s_client -connect vllm.concrete-security.com:443 -servername vllm.concrete-security.com < /dev/null 2>/dev/null | openssl x509 -noout -dates

# Force certificate renewal
docker compose -f cvm/docker-compose.yml exec nginx-cert-manager certbot renew --force-renewal
```

### EKM channel binding fails

1. Verify `EKM_SHARED_SECRET` is the same in both the CVM environment and the attestation service
2. Check that the nginx EKM module is compiled and loaded: `docker compose exec nginx-cert-manager nginx -V 2>&1 | grep ekm`
3. Review nginx error logs: `docker compose logs nginx-cert-manager --tail=50`

### Database or auth issues

```bash
# Test Supabase connection from a browser console
const { data, error } = await supabase.auth.getSession()
console.log(data, error)
```

- Verify `NEXT_PUBLIC_SUPABASE_URL` resolves and the anon key is correct
- Check Supabase dashboard for auth logs and RLS policy errors
- Ensure JWT expiry is set to 24 hours in Supabase auth settings
