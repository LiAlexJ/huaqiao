#!/usr/bin/env bash
set -euo pipefail

RESOURCE_GROUP="${1:?Usage: infra/logs.sh <resource-group>}"

az vm run-command invoke --resource-group "$RESOURCE_GROUP" --name sdcc-translator-proxy \
  --command-id RunShellScript --scripts "journalctl -u proxy -n 100 --no-pager" \
  --query "value[0].message" --output tsv
