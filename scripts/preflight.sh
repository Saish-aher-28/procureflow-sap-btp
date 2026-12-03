#!/usr/bin/env bash
set -euo pipefail
command -v cf >/dev/null || { echo 'Cloud Foundry CLI is required.' >&2; exit 1; }
cf plugins | awk '$1 == "multiapps" { found=1 } END { exit !found }' ||
  { echo 'Install the MultiApps plugin before deploying.' >&2; exit 1; }
target="$(cf target)"
printf '%s\n' "$target"
: "${CF_EXPECTED_ORG:?Set CF_EXPECTED_ORG}"
: "${CF_EXPECTED_SPACE:?Set CF_EXPECTED_SPACE}"
test "$(awk -F': *' '/^org:/ {print $2}' <<<"$target")" = "$CF_EXPECTED_ORG"
test "$(awk -F': *' '/^space:/ {print $2}' <<<"$target")" = "$CF_EXPECTED_SPACE"
cf oauth-token >/dev/null
for service in procureflow-db procureflow-uaa procureflow-destinations; do
  cf service "$service" >/dev/null
done
# Marketplace visibility is a CF check for available offerings. Cockpit confirms entitlement/quota.
cf marketplace -e hana
cf marketplace -e xsuaa
cf marketplace -e destination
: "${BPA_START_URL:?Set BPA_START_URL}"
: "${BPA_DEFINITION_ID:?Set BPA_DEFINITION_ID}"
: "${BPA_TOKEN_URL:?Set BPA_TOKEN_URL}"
: "${BPA_CLIENT_ID:?Set BPA_CLIENT_ID}"
: "${BPA_CLIENT_SECRET:?Set BPA_CLIENT_SECRET}"
if [[ -z "${SUPPLIER_DESTINATION:-}" ]]; then
  : "${SUPPLIER_URL:?Set SUPPLIER_URL or SUPPLIER_DESTINATION}"
  : "${SUPPLIER_TOKEN_URL:?Set SUPPLIER_TOKEN_URL}"
  : "${SUPPLIER_CLIENT_ID:?Set SUPPLIER_CLIENT_ID}"
  : "${SUPPLIER_CLIENT_SECRET:?Set SUPPLIER_CLIENT_SECRET}"
fi
echo 'Preflight passed. Confirm cockpit quota and provide runtime configuration securely before deployment.'
