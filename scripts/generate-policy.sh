#!/usr/bin/env bash
# generate-policy.sh -- Generate the ClearContract attestation policy file
# with real measurements from a running CVM.
#
# Usage:
#   ./scripts/generate-policy.sh [--attestation-url URL] [--output FILE]
#
# Prerequisites:
#   - Python 3.11+ with no extra dependencies (stdlib only)
#   - A running CVM with the attestation service available
#   - jq installed
#
# This script:
#   1. Fetches a live TDX attestation quote from the CVM
#   2. Extracts MRTD, RTMR0-2 from the quote
#   3. Computes RTMR3 using calc_rtmr3.py (by-tee mode)
#   4. Reads Docker image digests from docker-compose.yml
#   5. Reads the model hash from the CVM /model-hash endpoint
#   6. Writes a complete clearcontract-policy.json

set -euo pipefail

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCRIPTS_DIR="${REPO_ROOT}/scripts"
CVM_DIR="${REPO_ROOT}/cvm"
COMPOSE_FILE="${CVM_DIR}/docker-compose.yml"
POLICY_TEMPLATE="${CVM_DIR}/clearcontract-policy.json"
DEFAULT_OUTPUT="${CVM_DIR}/clearcontract-policy.json"
DEFAULT_ATTESTATION_URL="https://vllm.concrete-security.com/tdx_quote"

# ---------------------------------------------------------------------------
# CLI flags
# ---------------------------------------------------------------------------

ATTESTATION_URL="$DEFAULT_ATTESTATION_URL"
OUTPUT_FILE="$DEFAULT_OUTPUT"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --attestation-url)
      ATTESTATION_URL="$2"
      shift 2
      ;;
    --output)
      OUTPUT_FILE="$2"
      shift 2
      ;;
    --help|-h)
      echo "Usage: $0 [--attestation-url URL] [--output FILE]"
      echo ""
      echo "  --attestation-url   Attestation quote endpoint (default: ${DEFAULT_ATTESTATION_URL})"
      echo "  --output            Output policy file path (default: ${DEFAULT_OUTPUT})"
      exit 0
      ;;
    *)
      echo "Unknown flag: $1" >&2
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

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || error "Required command not found: $1"
}

# ---------------------------------------------------------------------------
# Preflight
# ---------------------------------------------------------------------------

require_cmd python3
require_cmd jq
require_cmd curl

if [[ ! -f "$COMPOSE_FILE" ]]; then
  error "docker-compose.yml not found at ${COMPOSE_FILE}"
fi

if [[ ! -f "${SCRIPTS_DIR}/calc_rtmr3.py" ]]; then
  error "calc_rtmr3.py not found at ${SCRIPTS_DIR}/calc_rtmr3.py"
fi

# Derive the CVM base URL from the attestation URL (strip /tdx_quote suffix)
CVM_HOST="${ATTESTATION_URL%/tdx_quote}"
CVM_HOST="${CVM_HOST%/}"

# ---------------------------------------------------------------------------
# Step 1: Fetch live attestation quote
# ---------------------------------------------------------------------------

info "=== Step 1: Fetch attestation quote from ${ATTESTATION_URL} ==="

REPORT_DATA=$(python3 -c "import secrets; print(secrets.token_hex(32))")

QUOTE_JSON=$(curl -sf -X POST \
  -H "Content-Type: application/json" \
  -d "{\"report_data\": \"${REPORT_DATA}\"}" \
  "$ATTESTATION_URL") || error "Failed to fetch attestation quote from ${ATTESTATION_URL}"

# Validate quote response
SUCCESS=$(echo "$QUOTE_JSON" | jq -r '.success // false')
if [[ "$SUCCESS" != "true" ]]; then
  error "Attestation service returned failure: $(echo "$QUOTE_JSON" | jq -r '.error // "unknown"')"
fi

info "Attestation quote fetched successfully."

# ---------------------------------------------------------------------------
# Step 2: Extract TDX measurements from the quote
# ---------------------------------------------------------------------------

info "=== Step 2: Extract TDX measurements ==="

# Extract measurements from the quote body.
# The quote structure places measurements under .quote.body or .quote directly,
# depending on the attestation service version.
extract_measurement() {
  local field="$1"
  local value
  value=$(echo "$QUOTE_JSON" | jq -r ".quote.body.${field} // .quote.${field} // empty" 2>/dev/null)
  if [[ -z "$value" ]]; then
    warn "Could not extract ${field} from quote -- setting to empty"
    value=""
  fi
  echo "$value"
}

MRTD=$(extract_measurement "mr_td")
RTMR0=$(extract_measurement "rtmr_0")
RTMR1=$(extract_measurement "rtmr_1")
RTMR2=$(extract_measurement "rtmr_2")

# ---------------------------------------------------------------------------
# Step 3: Compute RTMR3 using calc_rtmr3.py
# ---------------------------------------------------------------------------

info "=== Step 3: Compute RTMR3 via calc_rtmr3.py (by-tee) ==="

# Capture stderr (component hashes) to a temp file while reading stdout (RTMR3)
RTMR3_STDERR=$(mktemp)
trap "rm -f '$RTMR3_STDERR'" EXIT

RTMR3=$(python3 "${SCRIPTS_DIR}/calc_rtmr3.py" by-tee \
  --attestation-url "$ATTESTATION_URL" \
  --report-data "$REPORT_DATA" \
  --show-components 2>"$RTMR3_STDERR") || error "calc_rtmr3.py failed"

# Extract the rootfs hash (OS image hash) from --show-components stderr output
ROOTFS_HASH=$(grep '^NEXT_PUBLIC_EXPECTED_ROOTFS_HASH=' "$RTMR3_STDERR" | cut -d= -f2)
if [[ -z "$ROOTFS_HASH" ]]; then
  warn "Could not extract rootfs hash from calc_rtmr3.py output"
fi

info "RTMR3: ${RTMR3}"
info "OS image (rootfs) hash: ${ROOTFS_HASH}"

# ---------------------------------------------------------------------------
# Step 4: Extract Docker image digests from docker-compose.yml
# ---------------------------------------------------------------------------

info "=== Step 4: Read image digests from docker-compose.yml ==="

extract_digest() {
  local image_name="$1"
  local digest
  digest=$(grep -o "${image_name}@sha256:[a-f0-9]*" "$COMPOSE_FILE" | sed 's/.*@//' || true)
  if [[ -z "$digest" ]]; then
    warn "Could not find digest for ${image_name} in docker-compose.yml"
    digest=""
  fi
  echo "$digest"
}

VLLM_DIGEST=$(extract_digest "vllm-openai")
CERT_MANAGER_DIGEST=$(extract_digest "cert-manager")
ATTESTATION_DIGEST=$(extract_digest "attestation-service")
AUTH_DIGEST=$(extract_digest "auth-service")

info "  vllm:                ${VLLM_DIGEST}"
info "  cert-manager:        ${CERT_MANAGER_DIGEST}"
info "  attestation-service: ${ATTESTATION_DIGEST}"
info "  auth-service:        ${AUTH_DIGEST}"

# ---------------------------------------------------------------------------
# Step 5: Read model hash from CVM
# ---------------------------------------------------------------------------

info "=== Step 5: Read model hash from CVM ==="

MODEL_HASH=""
model_hash_response=$(curl -sf "${CVM_HOST}/model-hash" 2>&1) || {
  warn "Could not fetch model hash from ${CVM_HOST}/model-hash"
  model_hash_response=""
}

if [[ -n "$model_hash_response" ]]; then
  MODEL_HASH=$(echo "$model_hash_response" | jq -r '.hash // .model_hash // empty' 2>/dev/null || echo "")
fi

if [[ -n "$MODEL_HASH" ]]; then
  info "Model hash: ${MODEL_HASH}"
else
  warn "Model hash not available -- policy will have an empty model hash."
fi

# ---------------------------------------------------------------------------
# Step 6: Generate policy JSON
# ---------------------------------------------------------------------------

info "=== Step 6: Generate policy file ==="

TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

jq -n \
  --arg mrtd "$MRTD" \
  --arg rtmr0 "$RTMR0" \
  --arg rtmr1 "$RTMR1" \
  --arg rtmr2 "$RTMR2" \
  --arg rtmr3 "$RTMR3" \
  --arg rootfs_hash "$ROOTFS_HASH" \
  --arg vllm_digest "$VLLM_DIGEST" \
  --arg cert_digest "$CERT_MANAGER_DIGEST" \
  --arg attest_digest "$ATTESTATION_DIGEST" \
  --arg auth_digest "$AUTH_DIGEST" \
  --arg model_hash "$MODEL_HASH" \
  --arg timestamp "$TIMESTAMP" \
  '{
    "$schema": "https://concrete-security.com/schemas/atlas-policy-v1.json",
    "version": "1.0.0",
    "name": "clearcontract-production",
    "description": "ClearContract production CVM policy -- generated by scripts/generate-policy.sh",
    "measurements": {
      "mrtd": $mrtd,
      "rtmr0": $rtmr0,
      "rtmr1": $rtmr1,
      "rtmr2": $rtmr2,
      "rtmr3": $rtmr3
    },
    "os_image": {
      "hash": $rootfs_hash
    },
    "images": {
      "vllm": { "digest": $vllm_digest },
      "cert-manager": { "digest": $cert_digest },
      "attestation-service": { "digest": $attest_digest },
      "auth-service": { "digest": $auth_digest }
    },
    "model": {
      "hash": $model_hash
    },
    "generatedAt": $timestamp
  }' > "$OUTPUT_FILE"

info "Policy written to: ${OUTPUT_FILE}"

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------

echo ""
echo "=============================================="
echo "  ClearContract Policy Generation Summary"
echo "=============================================="
echo ""
cat "$OUTPUT_FILE"
echo ""
echo ""
info "Policy file: ${OUTPUT_FILE}"
info "Next: deploy the frontend to Vercel and run the verification checklist."
