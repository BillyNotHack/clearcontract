# Shade Migration & Codebase Updates Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Migrate ClearContract's CVM from manually-assembled Docker services to the Shade framework, fix stale references, and add documentation for new Concrete Security discoveries (Private OpenCode, deployment portability, performance).

**Architecture:** Three tiers of changes — Tier 1 fixes two stale references (test mock + comment), Tier 2 migrates the CVM to Shade (prerequisites check, shade.yml, generated compose, dev override rewrite, updated scripts/tests), Tier 3 adds documentation (dead endpoint cleanup, Private OpenCode, portability, performance/compliance). Each tier is independently committable.

**Tech Stack:** Next.js 16 (TypeScript, Vitest), Python (FastAPI, uv, pytest), Docker Compose, Shade CLI, Bash scripts

**Key reference files (verified during review):**
- `frontend/lib/atlas-client.ts:369` — imports `@concrete-security/atlas-wasm` (dynamic)
- `frontend/package.json:17` — `"@concrete-security/atlas-wasm": "0.2.0"`
- `frontend/tests/unit/lib/atlas-client-error-handling.test.ts:7-12` — correct mock pattern
- `cvm/cert-manager/nginx_conf/https.conf` — actual production routes
- `cvm/cert-manager/ngx_http_ekm_module/ngx_http_ekm_module.c` — custom EKM C module
- `cvm/docker-compose.dev.override.yml` — builds all 3 infra services from local dirs

---

## Tier 1: Bug Fixes (Stale References)

### Task 1: Fix stale WASM mock in atlas-client test

**Files:**
- Modify: `frontend/tests/unit/lib/atlas-client.test.ts:3-6`

**Context:** The test file mocks a non-existent path `@/lib/atlas-wasm/atls-fetch.js` with an old function name `createRatlsFetch`. The actual import is `@concrete-security/atlas-wasm` (confirmed at `atlas-client.ts:369` and `package.json:17`). The sibling test file `atlas-client-error-handling.test.ts:7-12` already uses the correct mock — this task aligns the two.

**Step 1: Update the mock to match the real module path and shape**

Change lines 3-6 of `frontend/tests/unit/lib/atlas-client.test.ts` from:

```typescript
// Mock the WASM module before importing the client
vi.mock("@/lib/atlas-wasm/atls-fetch.js", () => ({
  createRatlsFetch: vi.fn(() => vi.fn()),
}))
```

To:

```typescript
// Mock the Atlas WASM package to avoid loading real WASM in unit tests.
// Shape must match AtlasWasmModule: default (init fn) + AtlsHttp.connect.
// See atlas-client-error-handling.test.ts for the authoritative mock pattern.
vi.mock("@concrete-security/atlas-wasm", () => ({
  default: vi.fn(async () => ({})),
  AtlsHttp: {
    connect: vi.fn(),
  },
}))
```

Why this shape:
- `default: vi.fn(async () => ({}))` — `atlas-client.ts:242` calls `mod.default()` and expects a Promise. Plain `vi.fn()` returns `undefined`, which would fail if `loadWasmModule()` is ever invoked.
- `AtlsHttp.connect` — `atlas-client.ts:370` checks `mod.AtlsHttp` and throws `"Unsupported @concrete-security/atlas-wasm API shape"` if missing. Without it, any future test that calls `createAtlasClient` would throw.

**Step 2: Run the tests to verify they pass**

Run: `cd frontend && pnpm test:unit -- tests/unit/lib/atlas-client.test.ts`
Expected: All 18 tests pass (deriveTargetHost: 5, getAtlasProxyUrl: 4, isAtlasConfigured: 2, parseAppComposeServices: 4, getImageUrl: 3).

**Step 3: Commit**

```bash
git add frontend/tests/unit/lib/atlas-client.test.ts
git commit -m "fix(frontend): update stale WASM mock in atlas-client test

The test mocked a non-existent path (@/lib/atlas-wasm/atls-fetch.js)
with an old function name (createRatlsFetch). Updated to mock the
actual @concrete-security/atlas-wasm package with the correct module
shape (default init + AtlsHttp.connect), matching the pattern in
atlas-client-error-handling.test.ts."
```

---

### Task 2: Remove stale Umbra comment in document-parser.ts

**Files:**
- Modify: `frontend/lib/document-parser.ts:40`

**Context:** Line 40 contains a stale reference: `* Reuses the existing pdf.ts loadPdfjs pattern from Umbra.` ClearContract's PDF parser is its own implementation. The comment is misleading.

**Step 1: Remove the stale comment**

Change the docstring for `parsePdf` (lines 38-41) from:

```typescript
/**
 * Parse a PDF file using pdf.js Web Worker.
 * Reuses the existing pdf.ts loadPdfjs pattern from Umbra.
 */
```

To:

```typescript
/**
 * Parse a PDF file using pdf.js Web Worker.
 */
```

**Step 2: Run the tests to verify nothing broke**

Run: `cd frontend && pnpm test:unit`
Expected: All unit tests pass.

**Step 3: Commit**

```bash
git add frontend/lib/document-parser.ts
git commit -m "fix(frontend): remove stale Umbra reference from document-parser

The comment referenced 'the existing pdf.ts loadPdfjs pattern from
Umbra' but ClearContract's parser is its own implementation."
```

---

## Tier 2: Shade Migration

> **GATE:** Tier 2 is a significant infrastructure change. It MUST NOT begin until Task 3 (prerequisites) passes. If any prerequisite fails, Tier 2 is blocked — skip to Tier 3 and file an issue for the missing Shade feature.

### Task 3: Verify Shade prerequisites (GATE)

**Files:** None (research-only task)

**Context:** ClearContract's CVM relies on three security-critical features that Shade must support for the migration to proceed. This task verifies each one before any code changes. If any check fails, the entire Tier 2 is blocked.

**Step 1: Install Shade CLI**

Run: `pip install shade-cvm` (or `pip install git+https://github.com/concrete-security/shade.git`)
Expected: `shade --version` outputs a version number.

If Shade is not installable, STOP. Tier 2 is blocked.

**Step 2: Verify Shade's cert-manager includes the EKM nginx module**

The ClearContract CVM uses a custom nginx C module (`ngx_http_ekm_module.c`) that exports TLS Exported Keying Material as the `$ekm_channel_binding` nginx variable. This variable is forwarded as `X-TLS-EKM-Channel-Binding` on the `/tdx_quote` route for RFC 9266 channel binding.

Check: Does Shade's cert-manager Docker image include this module?

```bash
# Option A: Check Shade source
shade info cert-manager  # or check Shade's GitHub for ngx_http_ekm_module

# Option B: Pull the image and check
docker pull <shade-cert-manager-image>
docker run --rm <shade-cert-manager-image> nginx -V 2>&1 | grep ekm
```

Expected: The EKM module is present.

If MISSING: **STOP. Tier 2 is blocked.** The EKM module is the core of the channel binding security model. Without it, attestation can be forged.

**Step 3: Verify Shade supports CORS origin restrictions**

Current nginx config restricts CORS to `*.concrete-security.com` and `*.vercel.app`. Check if `shade.yml` supports custom CORS rules.

```bash
shade init --help  # Check for CORS-related options
# Or read Shade documentation
```

If Shade doesn't support CORS config: The migration can still proceed, but the CORS rules must be applied via a post-build nginx config patch or Shade extension.

**Step 4: Verify Shade supports nginx-direct health responses**

Current config handles `/health` directly in nginx (`return 200 "healthy\n"`) — NOT proxied to vLLM. This is critical because vLLM takes up to 90 minutes to load the model; the health check must work during that window.

Check: Does Shade support routes that return a static response from nginx without proxying?

**Step 5: Verify Shade supports auth subrequests**

Current config uses `auth_request /_auth` (nginx auth subrequest to auth-service) for the `/metrics` endpoint. Check if Shade supports this pattern.

**Step 6: Document findings**

Create a brief findings file:

```bash
# Record findings
cat > cvm/SHADE_MIGRATION_NOTES.md << 'EOF'
# Shade Migration Prerequisites

- [ ] Shade CLI installed: version ___
- [ ] EKM nginx module: present / MISSING
- [ ] CORS config: supported / needs workaround
- [ ] Nginx-direct health: supported / needs workaround
- [ ] Auth subrequests: supported / needs workaround

If any item is MISSING with no workaround, Tier 2 is blocked.
EOF
```

**Step 7: Commit**

```bash
git add cvm/SHADE_MIGRATION_NOTES.md
git commit -m "chore(cvm): document Shade migration prerequisites

Verify EKM module, CORS, health endpoint, and auth subrequest
support in Shade before proceeding with migration."
```

---

### Task 4: Create shade.yml

**Files:**
- Create: `cvm/shade.yml`

**Depends on:** Task 3 passing all prerequisites.

**Context:** Shade generates `docker-compose.shade.yml` from a declarative `shade.yml`. Our CVM has 5 nginx routes (verified from `cert-manager/nginx_conf/https.conf`):

| Route | Upstream | Auth | Special |
|-------|----------|------|---------|
| `/health` | nginx-direct (200) | none | Returns `"healthy\n"` without proxying — must work during 90-min vLLM startup |
| `/_auth` | auth-service:8081 | internal | nginx `auth_request` subrequest target |
| `/metrics` | vllm:8000 | `auth_request /_auth` | Protected by bearer token via auth-service |
| `/tdx_quote` | attestation-service:8080 | none | Forwards `X-TLS-EKM-Channel-Binding` header |
| `/` (catch-all) | vllm:8000 | none | All other paths (including `/v1/*`) |

There are NO `/push-model` or `/model-hash` routes. Those exist only in the separate `clearcontract-model-serving` repo. The `deploy-cvm.sh` references them but they are dead code in this CVM.

**Step 1: Create shade.yml**

Write `cvm/shade.yml`. The exact schema depends on Shade's documentation — adapt field names accordingly:

```yaml
# ClearContract CVM — Shade configuration
# Generates nginx-cert-manager, attestation-service, auth-service automatically.
# App-specific services (vllm) are in docker-compose.app.yml.
#
# Routes verified against cert-manager/nginx_conf/https.conf.
# NO /push-model or /model-hash routes — those are in clearcontract-model-serving.

shade:
  version: "1.0"

domain: vllm.concrete-security.com

tls:
  provider: letsencrypt
  staging: false
  # TLS 1.3 required for EKM channel binding (RFC 9266)
  min_version: "1.3"

ekm:
  enabled: true
  # HMAC-SHA256 channel binding via X-TLS-EKM-Channel-Binding header
  shared_secret_env: EKM_SHARED_SECRET

auth:
  enabled: true

cors:
  allowed_origins:
    - "*.concrete-security.com"
    - "*.vercel.app"

routes:
  # Health check — nginx-direct, NOT proxied to vLLM.
  # Must work during the 90-minute model load window.
  - path: /health
    type: static
    response: "healthy\n"
    content_type: text/plain

  # Metrics — proxied to vLLM, protected by auth service
  - path: /metrics
    upstream: vllm:8000
    auth: required

  # TDX attestation — proxied to attestation-service with EKM header
  - path: /tdx_quote
    upstream: attestation-service:8080
    ekm_header: true

  # Catch-all — proxy everything else to vLLM (includes /v1/*)
  - path: /
    upstream: vllm:8000
```

**Important:** This YAML is a best-guess based on Shade's likely API. Read `shade init --help`, `shade validate --help`, or the Shade README and adjust field names to match the actual schema. The semantics (which routes, what upstreams, which features) are verified and correct.

**Step 2: Validate the shade.yml**

Run: `cd cvm && shade validate`
Expected: Validation passes with no errors.

If validation fails due to schema differences, adjust the YAML to match Shade's actual schema while preserving the same route semantics.

**Step 3: Commit**

```bash
git add cvm/shade.yml
git commit -m "feat(cvm): add shade.yml for Shade framework migration

Declares domain, TLS 1.3 (for EKM), auth, CORS, and route config.
Routes match the existing nginx config exactly:
- /health: nginx-direct (not proxied, works during model load)
- /metrics: vllm with auth
- /tdx_quote: attestation-service with EKM header
- /: catch-all to vllm

No /push-model or /model-hash — those are clearcontract-model-serving."
```

---

### Task 5: Create the app-only compose file

**Files:**
- Create: `cvm/docker-compose.app.yml`

**Context:** With Shade, the app compose file contains only app-specific services (vllm). Shade merges this with its generated infrastructure services. Extracted from the current `docker-compose.yml`.

**Step 1: Create docker-compose.app.yml with just the vllm service**

Write `cvm/docker-compose.app.yml`:

```yaml
# ClearContract app services — used by Shade.
# Shade generates infrastructure services (nginx, attestation, auth) separately.
# Final compose = shade build output merged with this file.

services:
  vllm:
    image: ghcr.io/concrete-security/vllm-openai@sha256:d6ee07e203f0e43dc6b80b600b972fe1dfc9e0eed7810343a4a1beb7727d5062
    container_name: vllm
    environment:
      - NVIDIA_VISIBLE_DEVICES=all
    volumes:
      - huggingface-cache:/root/.cache/huggingface
    runtime: nvidia
    expose:
      - "8000"
    command: >
      --model openai/gpt-oss-120b
      --tensor-parallel-size 1
      --gpu-memory-utilization 0.95
      --max-model-len 131072
      --max-num-seqs 8
      --reasoning-parser openai_gptoss
      --enable-auto-tool-choice
      --tool-call-parser openai
      --async-scheduling
      --allowed-origins []
    restart: unless-stopped
    healthcheck:
      start_interval: 1h30m
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3

volumes:
  huggingface-cache:
```

**Step 2: Generate the full Shade compose**

Run: `cd cvm && shade build`
Expected: Produces a combined compose file containing the 3 infrastructure services + the vllm service.

**Step 3: Verify the generated compose looks correct**

Check the output for:
- [ ] vllm service preserved exactly as specified
- [ ] nginx-cert-manager present with EKM module and TLS 1.3
- [ ] attestation-service present with dstack socket mount
- [ ] auth-service present
- [ ] Networks connecting nginx to all upstream services
- [ ] TLS cert volumes

**Step 4: Commit**

```bash
git add cvm/docker-compose.app.yml
git commit -m "feat(cvm): extract vllm into app-only compose for Shade

Shade merges this with its generated infrastructure services to produce
the final docker-compose.yml. Contains only the vllm service definition."
```

---

### Task 6: Replace manual docker-compose.yml and delete Shade-provided directories

**Files:**
- Modify: `cvm/docker-compose.yml` (replace with Shade output)
- Delete: `cvm/cert-manager/` (now Shade-provided)
- Delete: `cvm/auth-service/` (now Shade-provided)
- Delete: `cvm/attestation-service/` (now Shade-provided)

**WARNING:** This is the highest-risk task. Follow every step in order.

**Step 0: Create a backup branch**

```bash
git checkout -b backup/pre-shade-migration
git checkout -
```

**Step 1: Verify no ClearContract-specific code is lost**

Before deleting, confirm each directory's code exists in Shade:

**cert-manager/ checklist:**
- [ ] `ngx_http_ekm_module/ngx_http_ekm_module.c` — Custom C module for TLS EKM. MUST exist in Shade's cert-manager image. (Verified in Task 3 Step 2.)
- [ ] `nginx_conf/https.conf` — Routes. Replaced by shade.yml config.
- [ ] `nginx_conf/https-dev.conf` — Dev routes (adds `/debug/ekm`). Must be replicated in dev override.
- [ ] `nginx_conf/base.conf` — Upstream definition + HTTP→HTTPS redirect. Standard Shade behavior.
- [ ] `src/cert_manager/` — Certificate management (certbot, supervisor). Standard Shade.
- [ ] `tests/test_cmgr.py` — Unit test. Check if Shade has equivalent coverage.

**attestation-service/ checklist:**
- [ ] `attestation_service.py` — FastAPI TDX attestation with dstack_sdk. Standard Shade.
- [ ] `attestation_service_with_debug.py` — Dev variant with `/debug/ekm` endpoint. Must be available via Shade dev mode.
- [ ] `tests/test_ekm_validation.py` — Tests EKM HMAC validation. **CRITICAL.** If Shade doesn't test this, migrate the test to run against Shade's image.
- [ ] `tests/test_model_validation.py` — Tests model validation.
- [ ] `tests/test_report_data.py` — Tests report data formatting.

**auth-service/ checklist:**
- [ ] `src/auth_service/main.py` — Simple bearer token HTTP auth. Standard Shade.
- [ ] No custom tests to preserve.

If ANY critical item is NOT in Shade, STOP and document the gap. Decide whether to:
(a) Keep the custom directory alongside Shade (hybrid approach)
(b) Submit a PR to Shade adding the missing feature
(c) Defer the migration

**Step 2: Replace docker-compose.yml with Shade output**

Run: `cd cvm && shade build --output docker-compose.yml`

**Step 3: Verify the generated file before deleting anything**

```bash
# Diff the new compose against the old one
diff <(git show HEAD:cvm/docker-compose.yml) cvm/docker-compose.yml

# Verify all 4 services present
grep -c 'container_name:' cvm/docker-compose.yml
# Expected: 4 (vllm, nginx-cert-manager, attestation-service, auth-service)

# Verify EKM-related config exists
grep -i 'ekm\|channel.binding' cvm/docker-compose.yml
```

**Step 4: Delete the manual service directories**

Only after Step 3 passes:

```bash
rm -rf cvm/cert-manager/
rm -rf cvm/auth-service/
rm -rf cvm/attestation-service/
```

**Step 5: Commit (before testing — so rollback is easy)**

```bash
git add -A cvm/
git commit -m "feat(cvm): migrate to Shade framework

Replace manually-assembled CVM services with Shade-generated
infrastructure. Delete cert-manager, auth-service, and
attestation-service directories — now auto-generated by Shade.

BREAKING: CVM deployment now requires Shade CLI.

Rollback: git checkout backup/pre-shade-migration -- \
  cvm/cert-manager cvm/auth-service cvm/attestation-service \
  cvm/docker-compose.yml"
```

---

### Task 7: Rewrite docker-compose.dev.override.yml for Shade

**Files:**
- Modify: `cvm/docker-compose.dev.override.yml` (full rewrite)

**Context:** The current dev override has hard dependencies on the deleted directories:
- Line 25-27: `build: context: ./cert-manager` — directory deleted
- Line 36: `volumes: ./cert-manager/nginx_conf/https-dev.conf:...` — file deleted
- Line 49-50: `build: context: ./attestation-service` — directory deleted
- Line 55: `volumes: ./attestation-service/attestation_service_with_debug.py:...` — file deleted
- Line 68-69: `build: context: ./auth-service` — directory deleted

With Shade, the infrastructure services come from Shade's registry images. The dev override needs to:
1. Replace local builds with Shade-provided dev images (or env overrides)
2. Keep the vllm mock (unchanged)
3. Inject dev secrets
4. Preserve ACME test tokens for testing

**Step 1: Rewrite the dev override**

Write `cvm/docker-compose.dev.override.yml`:

```yaml
# Dev overrides for Shade-generated services.
# Uses Shade-provided images (no local builds needed).

services:
  # Mock vLLM service — unchanged from before
  vllm:
    image: python:3.11-slim
    container_name: vllm-mock
    runtime: runc
    configs:
      - source: mock_server
        target: /app/mock_server.py
        mode: 0444
      - source: mock_entrypoint
        target: /app/entrypoint.sh
        mode: 0744
    command:
    entrypoint: /app/entrypoint.sh
    healthcheck:
      start_period: 10s
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"]
      interval: 30s
      timeout: 10s
      retries: 3

  # Shade-provided services — override env vars for dev
  nginx-cert-manager:
    environment:
      - DOMAIN=localhost
      - DEV_MODE=true
      - EMAIL=test@test.com
      - EKM_SHARED_SECRET=dev-ekm-secret-change-in-production-min-32-chars
    configs:
      - source: acme_test_token_1
        target: /acme-challenge/.well-known/acme-challenge/test-challenge-token-dev
        mode: 0644
      - source: acme_test_token_2
        target: /acme-challenge/.well-known/acme-challenge/VGVzdENoYWxsZW5nZURldg
        mode: 0644
      - source: acme_test_token_3
        target: /acme-challenge/.well-known/acme-challenge/dev-test-with-hyphens
        mode: 0644

  attestation-service:
    environment:
      - WORKERS=1
      - EKM_SHARED_SECRET=dev-ekm-secret-change-in-production-min-32-chars

  auth-service:
    environment:
      - AUTH_SERVICE_TOKEN=test-metrics-token-dev
      - MIN_AUTH_SERVICE_TOKEN_LEN=20


configs:
  mock_entrypoint:
    content: |
      #!/bin/sh
      pip install fastapi[standard] uvicorn pydantic
      fastapi run --host 0.0.0.0 --port 8000 /app/mock_server.py
  mock_server:
    content: |
      from fastapi import FastAPI, HTTPException
      from pydantic import BaseModel
      from typing import List, Optional, Dict, Any
      import json
      import time

      app = FastAPI()

      class ChatMessage(BaseModel):
          role: str
          content: str

      class ChatCompletionRequest(BaseModel):
          model: str
          messages: List[ChatMessage]
          temperature: Optional[float] = 0.7
          max_tokens: Optional[int] = None
          stream: Optional[bool] = False

      class ChatCompletionResponse(BaseModel):
          id: str
          object: str = 'chat.completion'
          created: int
          model: str
          choices: List[Dict[str, Any]]
          usage: Dict[str, int]

      @app.get('/health')
      async def health():
          return {'status': 'ok'}

      @app.get('/metrics')
      async def metrics():
          return 'Mock Metrics'

      @app.get('/v1/models')
      async def list_models():
          return {
              'object': 'list',
              'data': [
                  {
                      'id': 'openai/gpt-oss-120b',
                      'object': 'model',
                      'created': int(time.time()),
                      'owned_by': 'mock'
                  }
              ]
          }

      @app.post('/v1/chat/completions')
      async def chat_completions(request: ChatCompletionRequest):
          mock_response = 'This is a mock response from the vLLM mock service. Your message was: ' + str(request.messages[-1].content if request.messages else 'No message')

          return {
              'id': 'chatcmpl-mock-' + str(int(time.time())),
              'object': 'chat.completion',
              'created': int(time.time()),
              'model': request.model,
              'choices': [
                  {
                      'index': 0,
                      'message': {
                          'role': 'assistant',
                          'content': mock_response
                      },
                      'finish_reason': 'stop'
                  }
              ],
              'usage': {
                  'prompt_tokens': 50,
                  'completion_tokens': 20,
                  'total_tokens': 70
              }
          }

      if __name__ == '__main__':
          import uvicorn
          uvicorn.run(app, host='0.0.0.0', port=8000)

  # ACME Challenge test files for development
  acme_test_token_1:
    content: |
      test-challenge-response-content-dev-mode-12345

  acme_test_token_2:
    content: |
      base64url-encoded-token-response-content

  acme_test_token_3:
    content: |
      hyphenated-token-response-for-testing
```

**Key differences from old override:**
- Infrastructure services no longer use `build:` (no local directories to build from)
- Infrastructure services no longer mount local files via `volumes:`
- Env var overrides for dev secrets are preserved
- vLLM mock is preserved identically
- ACME test tokens preserved

**Note:** If Shade's dev mode requires different overrides (e.g., `shade dev` command), adapt accordingly. The goal is: `docker compose -f docker-compose.yml -f docker-compose.dev.override.yml up` must work.

**Step 2: Verify dev compose merges correctly**

Run: `cd cvm && docker compose -f docker-compose.yml -f docker-compose.dev.override.yml config`
Expected: Valid merged config with all 4 services, no errors.

**Step 3: Commit**

```bash
git add cvm/docker-compose.dev.override.yml
git commit -m "feat(cvm): rewrite dev override for Shade migration

Replace local builds (deleted directories) with Shade-provided images
plus env var overrides. Preserve vLLM mock, dev secrets, and ACME
test tokens. Infrastructure services now use Shade registry images."
```

---

### Task 8: Update deploy-cvm.sh for Shade

**Files:**
- Modify: `scripts/deploy-cvm.sh`

**Context:** The deploy script has two issues to fix:
1. It builds 3 Docker images manually — replace with `shade build`
2. Steps 4-6 reference non-existent endpoints (`/push-model`, `/model-hash`, `/disable-push-model`). The ClearContract CVM has NO model-service. The vllm container auto-downloads its model via `--model openai/gpt-oss-120b`. These steps are dead code that silently fail (404 via catch-all route). Clean them up.

**Step 1: Read the current deploy script**

Already read. Key sections:
- Lines 33-38: `IMAGE_MAP` with cert-manager, auth-service, attestation-service → REMOVE
- Lines 119-146: Build loop → REPLACE with `shade build`
- Lines 157-175: Digest update in compose → SIMPLIFY (Shade manages its digests)
- Lines 200-230: Model push (`/push-model`) → REMOVE (endpoint doesn't exist)
- Lines 232-251: Model hash (`/model-hash`) → REMOVE (endpoint doesn't exist)
- Lines 253-267: Disable push (`/disable-push-model`) → REMOVE (endpoint doesn't exist)
- Lines 269-297: Summary → UPDATE

**Step 2: Rewrite the script**

Replace Step 1 (build) with:

```bash
# Step 1: Generate Shade compose
info "=== Step 1: Generate Shade compose ==="

require_cmd shade

if [[ "$DRY_RUN" == "true" ]]; then
  info "(dry-run) Would run: cd ${CVM_DIR} && shade build --output docker-compose.yml"
else
  cd "$CVM_DIR"
  shade build --output docker-compose.yml
  info "Shade compose generated."
  cd "$REPO_ROOT"
fi
```

Replace Step 2 (digest update) with:

```bash
# Step 2: Read vllm digest from compose
info "=== Step 2: Read vllm image digest ==="
# Infrastructure service digests are managed by Shade
vllm_digest=$(grep -o 'vllm-openai@sha256:[a-f0-9]*' "$COMPOSE_FILE" | sed 's/.*@//' || true)
if [[ -n "$vllm_digest" ]]; then
  info "vLLM digest: ${vllm_digest}"
else
  warn "Could not extract vLLM digest from ${COMPOSE_FILE}"
fi
```

Remove the `IMAGE_MAP`, `DIGESTS`, `--skip-build` flag, `--skip-model-push` flag, and Steps 4-6 entirely.

Remove CLI flags `--skip-build` and `--skip-model-push` (no longer applicable).

Update the summary to show only the vLLM digest and remove model hash output.

**Step 3: Test the script in dry-run mode**

Run: `./scripts/deploy-cvm.sh --dry-run`
Expected: Script runs without errors, shows Shade build step, no model-push references.

**Step 4: Commit**

```bash
git add scripts/deploy-cvm.sh
git commit -m "feat(scripts): update deploy-cvm.sh for Shade framework

- Replace manual Docker build with shade build
- Remove dead code: /push-model, /model-hash, /disable-push-model
  endpoints don't exist in ClearContract's CVM (those are in
  clearcontract-model-serving)
- Shade now manages infrastructure service images"
```

---

### Task 9: Update generate-policy.sh for Shade

**Files:**
- Modify: `scripts/generate-policy.sh`

**Context:** The policy script extracts 4 image digests from docker-compose.yml. With Shade, the infrastructure service digests are in the Shade-generated compose file and should still use `@sha256:` format. The `extract_digest` function should work unchanged. The model hash step (Step 5) references `/model-hash` which doesn't exist — make it a warning, not a hard step.

**Step 1: Update Step 4 comment**

Add a note that infrastructure digests come from Shade:

```bash
info "=== Step 4: Read image digests ==="
info "Note: Infrastructure service digests are managed by Shade."
```

The `extract_digest` function and calls remain unchanged.

**Step 2: Update Step 5 to be clearly optional**

The `/model-hash` endpoint doesn't exist in ClearContract's CVM. The script already handles this gracefully (with `|| warn`), but update the comment:

```bash
info "=== Step 5: Read model hash from CVM (optional) ==="
info "Note: ClearContract CVM auto-loads model via vLLM --model flag."
info "      /model-hash is only available if using clearcontract-model-serving."
```

**Step 3: Test**

Run: `./scripts/generate-policy.sh --help`
Expected: Help output shown without errors.

**Step 4: Commit**

```bash
git add scripts/generate-policy.sh
git commit -m "chore(scripts): update generate-policy.sh for Shade

- Note that infrastructure digests are now Shade-managed
- Clarify that /model-hash is optional (ClearContract CVM
  auto-loads model via vLLM --model flag)"
```

---

### Task 10: Update CVM tests and Makefile for Shade

**Files:**
- Modify: `cvm/Makefile` (if compose file name changes)
- Modify: `cvm/docker-compose.hs.override.yml` (verify compatibility)
- Modify: `cvm/test_cvm.py` (if endpoint routes change)

**Context:** The integration tests (`test_cvm.py`) test through nginx. If Shade generates the same service names and routes, minimal changes needed. The Hyperstack override (`docker-compose.hs.override.yml`) only overrides vllm and should still work.

**Step 1: Verify service names in Shade output match current names**

Run: `grep 'container_name' cvm/docker-compose.yml` (after Shade migration)
Expected: Same names: vllm, nginx-cert-manager, attestation-service, auth-service.

If names differ, update `docker-compose.dev.override.yml` and `docker-compose.hs.override.yml` to match.

**Step 2: Verify dev compose works end-to-end**

Run: `cd cvm && docker compose -f docker-compose.yml -f docker-compose.dev.override.yml config`
Expected: Valid merged config.

**Step 3: Verify Hyperstack override compatibility**

Run: `cd cvm && docker compose -f docker-compose.yml -f docker-compose.hs.override.yml config`
Expected: Valid merged config. The HS override only touches vllm (`gpus: all`, `runtime: runc`), so it should work regardless of Shade changes.

**Step 4: Run the full test suite**

Run: `cd cvm && make dev-up && make test-all && make dev-down`
Expected: All tests pass.

If tests fail, check:
- Are endpoint paths the same? (`/health`, `/tdx_quote`, `/v1/models`, `/v1/chat/completions`, `/metrics`)
- Is the dev auth token still `test-metrics-token-dev`?
- Are ACME test tokens mounted correctly?

**Step 5: Commit (if changes were needed)**

```bash
git add cvm/Makefile cvm/docker-compose.dev.override.yml cvm/docker-compose.hs.override.yml cvm/test_cvm.py
git commit -m "chore(cvm): update tests and overrides for Shade migration

Verify and adapt dev/hs overrides and integration tests to work
with Shade-generated compose."
```

---

### Task 11: Update documentation for Shade migration

**Files:**
- Modify: `cvm/README.md`
- Modify: `CLAUDE.md`
- Modify: `DEPLOYMENT.md`
- Modify: `README.md`

**Depends on:** Task 6 completing successfully. Do NOT run this task if Task 6 was deferred or failed.

**Step 1: Update cvm/README.md**

Add Shade as a prerequisite. Update the service table to note which services are Shade-provided vs app-specific. Key changes:
- Prerequisites: add "Shade CLI (`pip install shade-cvm`)"
- Service table: mark nginx-cert-manager, attestation-service, auth-service as "(Shade-provided)"
- Development section: add `shade build` before `make dev-up`

**Step 2: Update root CLAUDE.md**

Update the repository structure to reflect deleted directories and new files:

```
cvm/
├── shade.yml                  # Shade CVM framework config
├── docker-compose.yml         # Generated by Shade (DO NOT edit manually)
├── docker-compose.app.yml     # App-specific services (vllm)
├── docker-compose.dev.override.yml  # Dev overrides (mock vLLM, dev secrets)
├── docker-compose.hs.override.yml   # Hyperstack overrides
├── vllm-patch/                # vLLM patches (custom Docker image)
├── prompts/                   # Legal analysis prompts
├── clause-benchmarks/         # Benchmark data
├── test_cvm.py                # Integration tests
└── Makefile                   # Build/test commands
```

Remove cert-manager/, auth-service/, attestation-service/ from the tree.

**Step 3: Update DEPLOYMENT.md**

In the CVM Deployment section:
- Add prerequisite: "Shade CLI installed"
- Add Step 0: `shade build` to generate docker-compose.yml
- Update Step 3 narrative to mention that `deploy-cvm.sh` now runs `shade build`
- Remove references to building cert-manager, auth-service, attestation-service images

**Step 4: Update root README.md**

In the repository structure, update the `cvm/` listing to show `shade.yml` instead of the 3 deleted directories.

**Step 5: Run build to verify no broken references**

Run: `cd frontend && pnpm build`
Expected: Build succeeds.

**Step 6: Commit**

```bash
git add cvm/README.md CLAUDE.md DEPLOYMENT.md README.md
git commit -m "docs: update documentation for Shade migration

Reflect that CVM infrastructure services are now Shade-generated.
Update repo structure, deployment guide, and development instructions.
Remove references to deleted cert-manager, auth-service, and
attestation-service directories."
```

---

## Tier 3: Documentation

> Tier 3 tasks are independent of Tier 2 and can be done regardless of whether the Shade migration proceeds. The only exception is Task 11 (above), which is Tier 2-specific.

### Task 12: Fix dead endpoint references in DEPLOYMENT.md

**Files:**
- Modify: `DEPLOYMENT.md`

**Context:** DEPLOYMENT.md references endpoints that don't exist in the ClearContract CVM:
- Line 126: "Record the model hash from `/model-hash`"
- Line 127: "Disable the `/push-model` endpoint permanently"
- Line 153: `curl ... /model-hash | jq .`
- Line 276: "`/push-model` endpoint permanently disabled"

These endpoints exist only in `clearcontract-model-serving`. The ClearContract CVM auto-downloads the model via `--model openai/gpt-oss-120b` in the vLLM command.

**Step 1: Remove dead endpoint references from the deploy script description**

In the "The script will:" list (around line 119-127), change:

```markdown
1. **Build** Docker images for cert-manager, auth-service, and attestation-service
2. **Push** them to GHCR with SHA-256 digests
3. **Update** `docker-compose.yml` with the new digests (with confirmation)
4. **Deploy** services via `docker compose up -d`
5. **Push** the legal model to the CVM (one-time operation)
6. **Record** the model hash from `/model-hash`
7. **Disable** the `/push-model` endpoint permanently
```

To:

```markdown
1. **Generate** Shade compose from `shade.yml` + `docker-compose.app.yml`
2. **Deploy** services via `docker compose up -d`
3. **Verify** CVM health and model availability
```

(Or, if Tier 2 hasn't been done yet, just remove steps 5-7 and keep steps 1-4.)

**Step 2: Remove dead model-hash curl from verification section**

Around line 153, remove or mark as N/A:
```markdown
# Model hash (only if using clearcontract-model-serving)
# curl -sf https://vllm.concrete-security.com/model-hash | jq .
```

**Step 3: Remove dead /push-model checklist item**

Around line 276, remove:
```markdown
- [ ] `/push-model` endpoint permanently disabled
```

**Step 4: Commit**

```bash
git add DEPLOYMENT.md
git commit -m "fix(docs): remove dead endpoint references from DEPLOYMENT.md

/push-model, /model-hash, and /disable-push-model don't exist in
ClearContract's CVM. Those endpoints are in clearcontract-model-serving.
ClearContract CVM auto-loads model via vLLM --model flag."
```

---

### Task 13: Add Private OpenCode reference to docs

**Files:**
- Modify: `DEPLOYMENT.md`
- Modify: `README.md`

**Context:** Private OpenCode (https://github.com/concrete-security/private-opencode) is a fork of OpenCode with aTLS — a TUI coding agent that connects to TEE-hosted models via aTLS directly (not through a browser WebSocket proxy). It could connect to the ClearContract CVM's port 443 endpoint, though compatibility with ClearContract's specific policy format has not been verified.

**Step 1: Add Private OpenCode section to README.md**

After the "Key features" section, add:

```markdown
### Alternative Interfaces

- **[Private OpenCode](https://github.com/concrete-security/private-opencode)** — TUI coding agent with aTLS. Connects directly to TEE-hosted models via aTLS (no browser required). Can be pointed at the same CVM endpoint for programmatic/CLI access. Note: compatibility with ClearContract's specific attestation policy has not yet been verified.
```

**Step 2: Add Private OpenCode note to DEPLOYMENT.md**

After the Post-MVP Verification Checklist, add:

```markdown
### Private OpenCode (Optional, Unverified)

Developers can potentially use [Private OpenCode](https://github.com/concrete-security/private-opencode) as a TUI interface to the CVM. Configuration (once verified):

1. Install Private OpenCode following its README
2. Point it to the same CVM endpoint (`vllm.concrete-security.com`)
3. Use `cvm/clearcontract-policy.json` as the policy file

**Status:** Not yet verified. Private OpenCode uses direct aTLS (not the browser WebSocket proxy), so the connection path differs from the frontend.
```

**Step 3: Commit**

```bash
git add README.md DEPLOYMENT.md
git commit -m "docs: add Private OpenCode as potential alternative CVM interface

Private OpenCode is a TUI coding agent with aTLS that could
connect to the same CVM infrastructure. Marked as unverified
since it uses a different connection path than the browser frontend."
```

---

### Task 14: Add deployment portability notes

**Files:**
- Modify: `DEPLOYMENT.md`

**Context:** Shade enables deployment on any TDX-capable infrastructure, not just Phala Cloud. Zama is releasing additional infra linked to Atlas. This reduces vendor lock-in risk.

**Step 1: Add portability section to DEPLOYMENT.md**

After the Architecture Overview section, add:

```markdown
### Deployment Portability

ClearContract's CVM can run on any TDX-capable infrastructure — Phala Cloud is the current deployment target but not a hard dependency. The Shade framework provides portability across:

- **Phala Cloud** (current production)
- **Any TDX-capable bare metal** (self-hosted)
- **Zama infrastructure** (coming — linked to Atlas)

Switching providers requires only updating the CVM_HOST and DNS configuration. The Docker images, shade.yml config, and attestation policy are infrastructure-agnostic.
```

**Step 2: Commit**

```bash
git add DEPLOYMENT.md
git commit -m "docs(deployment): add portability notes for CVM infrastructure

Document that Shade enables deployment on any TDX-capable infra,
not just Phala Cloud. Mention upcoming Zama infrastructure."
```

---

### Task 15: Add performance and compliance documentation

**Files:**
- Modify: `DEPLOYMENT.md`

**Context:** From Q&A discoveries: ~200 tokens/sec generation output, no TEE cost premium over standard GPU pricing, Atlas audit planned for end of Q2 2026.

**Step 1: Add performance section to DEPLOYMENT.md**

After the Production Verification Checklist > Performance section, add:

```markdown
### Performance Baselines

| Metric | Expected | Notes |
|--------|----------|-------|
| Generation throughput | ~200 tokens/sec | gpt-oss-120b on single GPU |
| TEE cost premium | None | Intel TDX built into standard NVIDIA hardware |
| Model load time | Up to 90 min | Initial cold start; healthcheck configured accordingly |
| Max context length | 131,072 tokens | Configured via `--max-model-len` |
```

**Step 2: Add Atlas audit status to DEPLOYMENT.md**

In the Post-MVP Verification Checklist or a new Compliance section:

```markdown
### Compliance Notes

- **Atlas audit:** Planned for end of Q2 2026. Until audited, Atlas WASM verification is the trust anchor for aTLS connections. Monitor https://github.com/concrete-security/atlas for audit results.
- **FHE integration:** No visibility from Concrete Security. Hybrid TEE+FHE is not planned — TEE is the weaker link in such a design, so FHE would not add meaningful security.
```

**Step 3: Commit**

```bash
git add DEPLOYMENT.md
git commit -m "docs(deployment): add performance baselines and compliance notes

Document ~200 tokens/sec throughput, zero TEE cost premium,
Atlas audit timeline (Q2 2026), and FHE status."
```

---

## Summary

| Task | Tier | Scope | Key Files | Risk |
|------|------|-------|-----------|------|
| 1 | Bug fix | Fix stale WASM mock | `frontend/tests/unit/lib/atlas-client.test.ts` | Low |
| 2 | Bug fix | Remove Umbra comment | `frontend/lib/document-parser.ts` | Low |
| 3 | Shade | **GATE: Verify prerequisites** | None (research) | N/A |
| 4 | Shade | Create shade.yml | `cvm/shade.yml` | Medium |
| 5 | Shade | Extract app compose | `cvm/docker-compose.app.yml` | Low |
| 6 | Shade | Replace compose + delete dirs | `cvm/docker-compose.yml`, `cvm/{cert,auth,attestation}-*` | **HIGH** |
| 7 | Shade | Rewrite dev override | `cvm/docker-compose.dev.override.yml` | **HIGH** |
| 8 | Shade | Update deploy script | `scripts/deploy-cvm.sh` | Medium |
| 9 | Shade | Update policy script | `scripts/generate-policy.sh` | Low |
| 10 | Shade | Update tests/Makefile/overrides | `cvm/Makefile`, `cvm/test_cvm.py`, `cvm/*.override.yml` | Medium |
| 11 | Shade | Update docs for Shade | `cvm/README.md`, `CLAUDE.md`, `DEPLOYMENT.md`, `README.md` | Low |
| 12 | Docs | Fix dead endpoint refs | `DEPLOYMENT.md` | Low |
| 13 | Docs | Private OpenCode ref | `README.md`, `DEPLOYMENT.md` | Low |
| 14 | Docs | Portability notes | `DEPLOYMENT.md` | Low |
| 15 | Docs | Performance/compliance | `DEPLOYMENT.md` | Low |

## Execution Order

```
Tier 1 (safe, do first):
  Task 1 ──┐
  Task 2 ──┤── independent, can run in parallel
           │
Tier 3 docs (safe, independent of Tier 2):
  Task 12 ─┐
  Task 13 ─┤── independent, can run in parallel
  Task 14 ─┤   (all modify DEPLOYMENT.md — batch into one commit
  Task 15 ─┘    if running in parallel to avoid conflicts)
           │
Tier 2 (gated, sequential):
  Task 3 ──► GATE: if any prerequisite fails, STOP
  Task 4 ──► shade.yml
  Task 5 ──► app compose
  Task 6 ──► replace + delete (backup branch first)
  Task 7 ──► dev override rewrite
  Task 8 ──► deploy script
  Task 9 ──► policy script
  Task 10 ─► tests (run full suite)
  Task 11 ─► docs (only after Task 6 succeeds)
```

**Rollback for Tier 2:** If any task in Tier 2 fails after Task 6:
```bash
git checkout backup/pre-shade-migration -- \
  cvm/cert-manager cvm/auth-service cvm/attestation-service \
  cvm/docker-compose.yml cvm/docker-compose.dev.override.yml
```

**If Tier 2 is blocked (Task 3 fails):** Implement Tier 1 + Tier 3 (Tasks 1-2, 12-15). File a GitHub issue for the missing Shade feature. Revisit Tier 2 when the prerequisite is resolved.
