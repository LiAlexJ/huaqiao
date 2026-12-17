#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

RESOURCE_GROUP="${1:?Usage: infra/deploy.sh <resource-group> [app-name]}"
APP_NAME="${2:-sdcc-translator-web}"
API_SOURCE=../session_function

echo "Building..."
npm run build
rm -rf "$API_SOURCE/dist"
npm --prefix "$API_SOURCE" run build

API=$(mktemp -d)
trap 'rm -rf "$API"' EXIT
cp -R "$API_SOURCE"/{host.json,package.json,package-lock.json,dist} "$API"
(cd "$API" && npm ci --omit=dev --no-bin-links --no-audit --no-fund)

echo "Creating or updating the static web app (Free plan) and its session storage..."
URL=$(az deployment group create \
  --resource-group "$RESOURCE_GROUP" \
  --template-file infra/static-web-app.json \
  --parameters name="$APP_NAME" \
  --query properties.outputs.url.value --output tsv)

echo "Uploading dist/ and the session API..."
TOKEN=$(az staticwebapp secrets list --name "$APP_NAME" --resource-group "$RESOURCE_GROUP" \
  --query properties.apiKey --output tsv)
BEFORE=$(node -e 'console.log(new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10))')
SWA_CLI_DEPLOYMENT_TOKEN="$TOKEN" npm_config_before="$BEFORE" \
  npx --yes @azure/static-web-apps-cli@2.1.0 deploy ./dist \
  --api-location "$API" --api-language node --api-version 22 --env production

echo "Live at $URL"
