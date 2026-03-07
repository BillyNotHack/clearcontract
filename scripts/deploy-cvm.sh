#!/usr/bin/env bash
# deploy-cvm.sh -- Deploy ClearContract CVM services to production.
#
# Usage:
#   ./scripts/deploy-cvm.sh [--skip-build] [--dry-run]
#
# Prerequisites:
#   - Docker with compose support
#   - Shade CLI installed (pip install git+https://github.com/concrete-security/shade.git)
#   - SSH/API access to the Phala Cloud CVM host
#   - .env file on CVM host with AUTH_SERVICE_TOKEN and EKM_SHARED_SECRET
#
# This script is idempotent: re-running it will regenerate the compose and redeploy.

set -euo pipefail

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CVM_DIR="${REPO_ROOT}/cvm"
SHADE_CONFIG="${CVM_DIR}/shade.yml"
APP_COMPOSE="${CVM_DIR}/docker-compose.app.yml"
COMPOSE_FILE="${CVM_DIR}/docker-compose.yml"

# CVM endpoint (override with CVM_HOST env var)
CVM_HOST="${CVM_HOST:-https://vllm.concrete-security.com}"

# ---------------------------------------------------------------------------
# CLI flags
# ---------------------------------------------------------------------------

SKIP_BUILD=false
DRY_RUN=false

for arg in "$@"; do
  case "$arg" in
    --skip-build) SKIP_BUILD=true ;;
    --dry-run)    DRY_RUN=true ;;
    --help|-h)
      echo "Usage: $0 [--skip-build] [--dry-run]"
      echo ""
      echo "  --skip-build   Skip Shade compose regeneration (use existing docker-compose.yml)"
      echo "  --dry-run      Print what would be done without executing"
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

if [[ ! -f "$SHADE_CONFIG" ]]; then
  error "shade.yml not found at ${SHADE_CONFIG}"
fi

if [[ ! -f "$APP_COMPOSE" ]]; then
  error "docker-compose.app.yml not found at ${APP_COMPOSE}"
fi

# ---------------------------------------------------------------------------
# Step 1: Regenerate compose from Shade config
# ---------------------------------------------------------------------------

if [[ "$SKIP_BUILD" == "true" ]]; then
  info "Skipping Shade build (--skip-build)"
else
  info "=== Step 1: Regenerate docker-compose.yml from Shade config ==="

  require_cmd shade

  if [[ "$DRY_RUN" == "true" ]]; then
    info "(dry-run) Would run: shade build -c ${SHADE_CONFIG} -f ${APP_COMPOSE} -o ${COMPOSE_FILE}"
  else
    cd "$CVM_DIR"
    shade build -c "$SHADE_CONFIG" -f "$APP_COMPOSE" -o "$COMPOSE_FILE"
    info "docker-compose.yml regenerated from shade.yml + docker-compose.app.yml"
  fi
fi

# Read image digests from the compose file for the summary
declare -A DIGESTS
while IFS= read -r line; do
  if [[ "$line" =~ image:\ (.+) ]]; then
    image="${BASH_REMATCH[1]}"
    name=$(echo "$image" | sed 's|.*/||; s|@.*||; s|:.*||')
    digest=$(echo "$image" | grep -o 'sha256:[a-f0-9]*' || echo "tag-based")
    DIGESTS["$name"]="$digest"
  fi
done < "$COMPOSE_FILE"

# ---------------------------------------------------------------------------
# Step 2: Deploy to Phala Cloud
# ---------------------------------------------------------------------------

info "=== Step 2: Deploy CVM services ==="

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
for name in "${!DIGESTS[@]}"; do
  echo "  ${name}: ${DIGESTS[$name]}"
done
echo ""
echo "Next steps:"
echo "  1. Run scripts/generate-policy.sh to generate the attestation policy"
echo "  2. Deploy frontend to Vercel with production environment variables"
echo "  3. Run the production verification checklist (see DEPLOYMENT.md)"
echo ""
