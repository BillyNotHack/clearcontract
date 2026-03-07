#!/usr/bin/env bash
# deploy-cvm.sh -- Build, push, and deploy ClearContract CVM services to Phala Cloud.
#
# Usage:
#   ./scripts/deploy-cvm.sh [--skip-build] [--skip-model-push] [--dry-run]
#
# Prerequisites:
#   - Docker with buildx support
#   - Authenticated to GHCR (ghcr.io/concrete-security)
#   - SSH/API access to the Phala Cloud CVM host
#   - AUTH_SERVICE_TOKEN environment variable set (for model push auth)
#
# This script is idempotent: re-running it will rebuild images with the same
# tags and redeploy.  The model push step is intentionally one-shot; use
# --skip-model-push on subsequent runs after the initial deployment.

set -euo pipefail

if ((BASH_VERSINFO[0] < 4)); then
  echo "ERROR: bash 4+ required for associative arrays. Install via: brew install bash" >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CVM_DIR="${REPO_ROOT}/cvm"
COMPOSE_FILE="${CVM_DIR}/docker-compose.yml"
GHCR_ORG="ghcr.io/concrete-security"

# Images to build and push (directory name -> GHCR image name)
declare -A IMAGE_MAP=(
  [cert-manager]=cert-manager
  [auth-service]=auth-service
  [attestation-service]=attestation-service
)

# vllm image is NOT built here -- it is maintained upstream.
# We only record its digest from the compose file.

# CVM endpoint (override with CVM_HOST env var)
CVM_HOST="${CVM_HOST:-https://vllm.concrete-security.com}"

# ---------------------------------------------------------------------------
# CLI flags
# ---------------------------------------------------------------------------

SKIP_BUILD=false
SKIP_MODEL_PUSH=false
DRY_RUN=false

for arg in "$@"; do
  case "$arg" in
    --skip-build)      SKIP_BUILD=true ;;
    --skip-model-push) SKIP_MODEL_PUSH=true ;;
    --dry-run)         DRY_RUN=true ;;
    --help|-h)
      echo "Usage: $0 [--skip-build] [--skip-model-push] [--dry-run]"
      echo ""
      echo "  --skip-build        Skip Docker image build & push"
      echo "  --skip-model-push   Skip pushing the legal model to the CVM"
      echo "  --dry-run           Print what would be done without executing"
      exit 0
      ;;
    *)
      echo "Unknown flag: $arg" >&2
      exit 1
      ;;
  esac
done

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

info()  { echo "[INFO]  $*"; }
warn()  { echo "[WARN]  $*" >&2; }
error() { echo "[ERROR] $*" >&2; exit 1; }

confirm() {
  local prompt="$1"
  if [[ "$DRY_RUN" == "true" ]]; then
    info "(dry-run) Would prompt: ${prompt}"
    return 0
  fi
  read -r -p "${prompt} [y/N] " response
  case "$response" in
    [yY][eE][sS]|[yY]) return 0 ;;
    *) return 1 ;;
  esac
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || error "Required command not found: $1"
}

# ---------------------------------------------------------------------------
# Preflight checks
# ---------------------------------------------------------------------------

require_cmd docker
require_cmd jq

if [[ ! -f "$COMPOSE_FILE" ]]; then
  error "docker-compose.yml not found at ${COMPOSE_FILE}"
fi

# ---------------------------------------------------------------------------
# Step 1: Build and push Docker images
# ---------------------------------------------------------------------------

# Associative array to collect digests (service -> sha256:...)
declare -A DIGESTS

if [[ "$SKIP_BUILD" == "true" ]]; then
  info "Skipping image build (--skip-build)"
else
  info "=== Step 1: Build and push Docker images ==="

  for svc_dir in "${!IMAGE_MAP[@]}"; do
    image_name="${IMAGE_MAP[$svc_dir]}"
    full_image="${GHCR_ORG}/${image_name}"
    build_ctx="${CVM_DIR}/${svc_dir}"

    if [[ ! -d "$build_ctx" ]]; then
      error "Build context not found: ${build_ctx}"
    fi

    info "Building ${full_image} from ${build_ctx} ..."
    if [[ "$DRY_RUN" == "true" ]]; then
      info "(dry-run) docker build -t ${full_image}:latest ${build_ctx}"
      info "(dry-run) docker push ${full_image}:latest"
    else
      docker build -t "${full_image}:latest" "${build_ctx}"
      docker push "${full_image}:latest"

      # Retrieve the pushed digest
      digest=$(docker inspect --format='{{index .RepoDigests 0}}' "${full_image}:latest" \
        | sed 's/.*@//')
      DIGESTS["${image_name}"]="$digest"
      info "  Digest: ${digest}"
    fi
  done
fi

# Always read the vllm digest from the compose file (not built locally)
vllm_digest=$(grep -o 'vllm-openai@sha256:[a-f0-9]*' "$COMPOSE_FILE" | sed 's/.*@//' || true)
if [[ -n "$vllm_digest" ]]; then
  DIGESTS[vllm]="$vllm_digest"
  info "vLLM digest (from compose): ${vllm_digest}"
else
  warn "Could not extract vLLM digest from ${COMPOSE_FILE}"
fi

# ---------------------------------------------------------------------------
# Step 2: Update docker-compose.yml with new digests
# ---------------------------------------------------------------------------

if [[ "$SKIP_BUILD" == "false" && "$DRY_RUN" == "false" ]]; then
  info "=== Step 2: Update docker-compose.yml image digests ==="

  confirm "Update image digests in docker-compose.yml?" && {
    for image_name in "${!DIGESTS[@]}"; do
      digest="${DIGESTS[$image_name]}"
      # Match the image line and replace the digest portion
      sed -i.bak -E \
        "s|(image: ${GHCR_ORG}/${image_name})@sha256:[a-f0-9]+|\1@${digest}|" \
        "$COMPOSE_FILE"
    done
    rm -f "${COMPOSE_FILE}.bak"
    info "docker-compose.yml updated with new digests."
  }
fi

# ---------------------------------------------------------------------------
# Step 3: Deploy to Phala Cloud
# ---------------------------------------------------------------------------

info "=== Step 3: Deploy CVM services ==="

if [[ "$DRY_RUN" == "true" ]]; then
  info "(dry-run) Would deploy via: docker compose -f ${COMPOSE_FILE} up -d"
else
  confirm "Deploy CVM services to production?" || {
    info "Deployment cancelled."
    exit 0
  }

  info "Pulling latest images and starting services ..."
  cd "$CVM_DIR"
  docker compose -f "$COMPOSE_FILE" pull
  docker compose -f "$COMPOSE_FILE" up -d
  info "CVM services deployed."
fi

# ---------------------------------------------------------------------------
# Step 4: Push legal model
# ---------------------------------------------------------------------------

if [[ "$SKIP_MODEL_PUSH" == "true" ]]; then
  info "Skipping model push (--skip-model-push)"
else
  info "=== Step 4: Push legal model ==="

  if [[ -z "${AUTH_SERVICE_TOKEN:-}" ]]; then
    warn "AUTH_SERVICE_TOKEN not set -- skipping model push."
    warn "Set AUTH_SERVICE_TOKEN and re-run without --skip-model-push."
  else
    if [[ "$DRY_RUN" == "true" ]]; then
      info "(dry-run) Would POST to ${CVM_HOST}/push-model"
    else
      confirm "Push legal model to CVM? This is a one-time operation." || {
        info "Model push skipped."
        SKIP_MODEL_PUSH=true
      }

      if [[ "$SKIP_MODEL_PUSH" == "false" ]]; then
        info "Pushing model ..."
        push_response=$(curl -sf -X POST \
          -H "Authorization: Bearer ${AUTH_SERVICE_TOKEN}" \
          "${CVM_HOST}/push-model" 2>&1) || {
          error "Model push failed. Response: ${push_response}"
        }
        info "Model push response: ${push_response}"
      fi
    fi
  fi
fi

# ---------------------------------------------------------------------------
# Step 5: Record model hash
# ---------------------------------------------------------------------------

MODEL_HASH=""
info "=== Step 5: Record model hash ==="

if [[ "$DRY_RUN" == "true" ]]; then
  info "(dry-run) Would GET ${CVM_HOST}/model-hash"
else
  model_hash_response=$(curl -sf "${CVM_HOST}/model-hash" 2>&1) || {
    warn "Could not retrieve model hash from ${CVM_HOST}/model-hash"
    model_hash_response=""
  }

  if [[ -n "$model_hash_response" ]]; then
    MODEL_HASH=$(echo "$model_hash_response" | jq -r '.hash // .model_hash // empty' 2>/dev/null || echo "$model_hash_response")
    info "Model hash: ${MODEL_HASH}"
  fi
fi

# ---------------------------------------------------------------------------
# Step 6: Disable model push endpoint
# ---------------------------------------------------------------------------

if [[ "$SKIP_MODEL_PUSH" == "false" && "$DRY_RUN" == "false" ]]; then
  info "=== Step 6: Disable model push endpoint ==="
  confirm "Permanently disable /push-model endpoint?" && {
    disable_response=$(curl -sf -X POST \
      -H "Authorization: Bearer ${AUTH_SERVICE_TOKEN}" \
      "${CVM_HOST}/disable-push-model" 2>&1) || {
      warn "Could not disable push-model endpoint. You may need to do this manually."
    }
    info "Disable response: ${disable_response:-OK}"
  }
fi

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------

echo ""
echo "=============================================="
echo "  ClearContract CVM Deployment Summary"
echo "=============================================="
echo ""
echo "Timestamp:  $(date -u +"%Y-%m-%dT%H:%M:%SZ")"
echo "CVM Host:   ${CVM_HOST}"
echo ""
echo "Image Digests:"
for image_name in "${!DIGESTS[@]}"; do
  echo "  ${image_name}: ${DIGESTS[$image_name]}"
done
echo ""
if [[ -n "$MODEL_HASH" ]]; then
  echo "Model Hash: ${MODEL_HASH}"
else
  echo "Model Hash: (not retrieved -- run 'curl ${CVM_HOST}/model-hash' manually)"
fi
echo ""
echo "Next steps:"
echo "  1. Run scripts/generate-policy.sh to generate the attestation policy"
echo "  2. Deploy frontend to Vercel with production environment variables"
echo "  3. Run the production verification checklist (see DEPLOYMENT.md)"
echo ""
