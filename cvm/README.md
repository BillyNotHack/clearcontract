# CVM — Confidential Virtual Machine Services

This directory contains the Docker services that run inside a Confidential Virtual Machine (CVM) on [Phala Cloud](https://phala.network/) with Intel TDX hardware isolation.

## Services

| Service | Port | Description |
|---------|------|-------------|
| `nginx-cert-manager` | 443 (external) | TLS termination, Let's Encrypt certificates, EKM channel binding, reverse proxy |
| `vllm` | 8000 (internal) | Legal analysis model serving via OpenAI-compatible API |
| `attestation-service` | 8080 (internal) | TDX quote generation via `dstack_sdk` for DCAP verification |
| `auth-service` | 8081 (internal) | Bearer token authentication for protected endpoints (metrics) |

## Architecture

```
Internet :443 → nginx (TLS + EKM) → vllm :8000           (inference)
                                   → attestation :8080    (TDX quotes)
                                   → auth-service :8081   (token auth)
```

All inter-service communication happens over the internal Docker network. Only port 443 is exposed externally. Docker images are pinned by SHA-256 digest in `docker-compose.yml` for reproducibility and policy verification.

## Development

```bash
make dev-up           # Start all services with dev overrides
make dev-down         # Stop services
make test-all         # Full integration test suite
DEV=false make test-all   # Test in production mode
```

Infrastructure services (nginx-cert-manager, attestation-service, auth-service) are provided by the
[Shade framework](https://github.com/concrete-security/shade). To regenerate the compose from config:

```bash
shade build -c shade.yml -f docker-compose.app.yml -o docker-compose.yml
```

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
