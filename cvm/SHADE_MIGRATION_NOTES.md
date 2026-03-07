# Shade Migration Prerequisites

Verified against Shade v0.1.0 (installed from `git+https://github.com/concrete-security/shade.git`).

## Checklist

- [x] Shade CLI installed: version 0.1.0
- [x] EKM nginx module: provided by Shade cert-manager image (framework-level feature)
- [x] CORS config: supported via `cvm.cors.origins`
- [x] Nginx-direct health: `/health` is a framework-reserved path (handled by cert-manager)
- [x] Auth subrequests: supported via `plugins.auth.enabled` + `route.auth_required`

## EKM Workaround

Shade's generator does NOT pass `EKM_SHARED_SECRET` to cert-manager or attestation-service
in the generated compose. The EKM module is built into the cert-manager image, but the
shared secret must be injected via compose override:

```yaml
# In docker-compose.override.yml or similar
services:
  nginx-cert-manager:
    environment:
      - EKM_SHARED_SECRET=${EKM_SHARED_SECRET}
  attestation-service:
    environment:
      - EKM_SHARED_SECRET=${EKM_SHARED_SECRET}
```

This is consistent with Shade's design: secrets come from the deployment environment, not
from the generated config. The `.env` file on the CVM host must contain `EKM_SHARED_SECRET`.

## Shade Schema Notes

- `app.name`: main app service name (must exist in user compose)
- `services.<name>.networks`: network assignments (cannot use `attestation` or `auth`)
- `cvm.domain`: production domain
- `cvm.cors.origins`: regex patterns for CORS
- `cvm.routes[].path`: must not conflict with reserved paths (`/health`, `/tdx_quote`, `/_auth`, `/debug/ekm`)
- `cvm.routes[].service`: target service (defaults to app.name)
- `cvm.routes[].port`: target port (required)
- `cvm.routes[].auth_required`: needs `plugins.auth.enabled`
- `cvm.routes[].cors`: inherit CORS (default true)
- `cvm.routes[].websocket`: WebSocket upgrade support
- `plugins.auth.enabled`: adds auth-service + `/_auth` subrequest endpoint

## Framework Images (v0.1.0)

- cert-manager: `ghcr.io/concrete-security/shade-cert-manager:sha-c38d373`
- attestation-service: `ghcr.io/concrete-security/shade-attestation-service:sha-b969eac`
- auth-service: `ghcr.io/concrete-security/shade-auth-service:sha-b969eac`
