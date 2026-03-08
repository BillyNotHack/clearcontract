# CVM — Confidential Virtual Machine Services

This directory contains the Docker services that run inside a Confidential Virtual Machine (CVM) on [Phala Cloud](https://phala.network/) with Intel TDX hardware isolation.

Infrastructure services are managed by the [Shade framework](https://github.com/concrete-security/shade) v0.1.0. Only the vLLM app service is defined locally.

## Services

| Service | Port | Source | Description |
|---------|------|--------|-------------|
| `nginx-cert-manager` | 443 (external) | Shade | TLS termination, Let's Encrypt certificates, EKM channel binding, CORS, reverse proxy |
| `vllm` | 8000 (internal) | Local | Legal analysis model serving via OpenAI-compatible API |
| `attestation-service` | 8080 (internal) | Shade | TDX quote generation via `dstack_sdk` for DCAP verification |
| `auth-service` | 8081 (internal) | Shade | Bearer token authentication for protected endpoints (metrics) |

## Architecture

```
Internet :443 → nginx (TLS + EKM) → vllm :8000           (inference)
                                   → attestation :8080    (TDX quotes)
                                   → auth-service :8081   (token auth)
```

All inter-service communication happens over internal Docker networks. Only port 443 is exposed externally. Docker images are pinned by SHA-256 digest in `docker-compose.yml` for reproducibility and policy verification.

### Networks

| Network | Services | Purpose |
|---------|----------|---------|
| `proxy` | nginx, vllm | App traffic |
| `attestation` | nginx, attestation-service | Isolated attestation |
| `auth` | nginx, auth-service | Isolated auth |

User services can only join the `proxy` network. `attestation` and `auth` are framework-internal.

## File structure

| File | Role | Editable? |
|------|------|-----------|
| `shade.yml` | Shade CVM config — domain, routes, CORS, auth | **Yes** (source of truth) |
| `docker-compose.app.yml` | App service definition (vllm only) | **Yes** |
| `docker-compose.yml` | Generated compose — Shade infra + app | **No** (regenerate via `shade build`) |
| `docker-compose.dev.override.yml` | Dev overrides — mock vLLM, dev secrets | **Yes** |
| `docker-compose.hs.override.yml` | Hyperstack GPU overrides | **Yes** |
| `test_cvm.py` | Integration test suite | **Yes** |
| `SHADE_MIGRATION_NOTES.md` | Shade prerequisites, workarounds, image tags | **Yes** |

## Development

```bash
make dev-up           # Start all services with dev overrides
make dev-down         # Stop services
make test-all         # Full integration test suite
DEV=false make test-all   # Test in production mode
make dev-full         # Full cycle: start → wait → test → stop
```

### Regenerating the compose

```bash
shade build -c shade.yml -f docker-compose.app.yml -o docker-compose.yml
```

**After regenerating**, re-add `EKM_SHARED_SECRET=${EKM_SHARED_SECRET}` to `nginx-cert-manager` and `attestation-service` environment sections. See `SHADE_MIGRATION_NOTES.md` for the EKM workaround details.

### Reserved framework paths

These paths are handled by Shade and cannot be overridden in `shade.yml`:

| Path | Handler | Description |
|------|---------|-------------|
| `/health` | cert-manager | Health check |
| `/tdx_quote` | attestation-service | TDX quote generation |
| `/_auth` | auth-service | Auth subrequest |
| `/debug/ekm` | cert-manager | EKM debugging (dev only) |

## Environment

Create a `.env` file (never committed):

```bash
AUTH_SERVICE_TOKEN=<strong-random-token>    # Bearer token for auth endpoints
EKM_SHARED_SECRET=<strong-random-secret>    # HMAC key for EKM channel binding
```

Generate strong secrets: `python3 -c "import secrets; print(secrets.token_urlsafe(48))"`

Set `NO_TDX=true` for development without TDX hardware.

## Deployment

See [DEPLOYMENT.md](../DEPLOYMENT.md) for the full production deployment guide, including `scripts/deploy-cvm.sh` and `scripts/generate-policy.sh`.
