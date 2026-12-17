#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

RESOURCE_GROUP="${1:?Usage: infra/deploy.sh <resource-group>}"
NAME=sdcc-translator-proxy

echo "Building..."
cargo build --release
FILES=(target/release/proxy infra/proxy.service)

echo "Creating or updating the VM, its address and firewall..."
for provider in Microsoft.Network Microsoft.Compute Microsoft.Storage Microsoft.DevTestLab; do
  az provider register --namespace "$provider" --wait --output none
done
az group create --name "$RESOURCE_GROUP" --location centralus --output none
KEY=$(az vm show --resource-group "$RESOURCE_GROUP" --name "$NAME" \
  --query "osProfile.linuxConfiguration.ssh.publicKeys[0].keyData" --output tsv 2>/dev/null || true)
if [ -z "$KEY" ]; then
  KEY_DIR=$(mktemp -d)
  ssh-keygen -q -t ed25519 -N "" -C throwaway -f "$KEY_DIR/key"
  KEY=$(cat "$KEY_DIR/key.pub")
  rm -rf "$KEY_DIR"
fi
OUTPUTS=$(az deployment group create \
  --resource-group "$RESOURCE_GROUP" \
  --template-file infra/vm.json \
  --parameters name="$NAME" sshPublicKey="$KEY" \
  --query "[properties.outputs.fqdn.value, properties.outputs.storageName.value]" --output tsv)
{ read -r HOST; read -r STORAGE; } <<<"$OUTPUTS"
az vm start --resource-group "$RESOURCE_GROUP" --name "$NAME" --output none

echo "Uploading the build..."
EXPIRY=$(date -u -d '+1 hour' '+%Y-%m-%dT%H:%MZ')
URIS=()
for file in "${FILES[@]}"; do
  blob=$(basename "$file")
  az storage blob upload --auth-mode key --account-name "$STORAGE" --container-name builds \
    --name "$blob" --file "$file" --overwrite --no-progress --only-show-errors --output none
  URIS+=("$(az storage blob generate-sas --auth-mode key --account-name "$STORAGE" --container-name builds \
    --name "$blob" --permissions r --expiry "$EXPIRY" --https-only --full-uri --only-show-errors --output tsv)")
done

echo "Installing on the VM..."
az deployment group create \
  --resource-group "$RESOURCE_GROUP" \
  --template-file infra/install.json \
  --parameters name="$NAME" build="$(cat "${FILES[@]}" | sha256sum | cut -c1-16)" \
    files="{\"uris\": [\"${URIS[0]}\", \"${URIS[1]}\"]}" \
  --output none

echo "Waiting for the certificate..."
for attempt in $(seq 60); do
  STATUS=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 \
    -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
    -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' "https://$HOST/check" || true)
  [ "$STATUS" = 404 ] && { echo "Live at wss://$HOST/connect"; exit 0; }
  sleep 2
done
echo "The proxy isn't answering. See its logs with: infra/logs.sh $RESOURCE_GROUP"
exit 1
