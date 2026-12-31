#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

STACK=huaqiao
GEMINI_KEY=/$STACK/gemini-key
export AWS_REGION=us-east-2 AWS_PAGER=""

usage() {
  echo "Usage: infra/server.sh create gemini|hy-simulmt, or on|off|delete"
  exit 1
}

set_server() {
  aws cloudformation deploy --stack-name "$STACK" --template-file stack.yaml \
    --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset \
    --parameter-overrides "$@"
}

server_id() {
  aws cloudformation describe-stack-resource --stack-name "$STACK" --logical-resource-id Server \
    --query StackResourceDetail.PhysicalResourceId --output text
}

wait_until_ready() {
  local url status
  url=$(aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='Url'].OutputValue" --output text)
  echo "Waiting for the translation engine to load..."
  for _ in {1..180}; do
    status=$(curl -s -o /dev/null -w '%{http_code}' --http1.1 -m 5 \
      -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
      -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==' \
      "$url/connect" || true)
    if [ "$status" = 101 ]; then
      echo "Ready at $url"
      return
    fi
    sleep 5
  done
  echo "It still isn't answering."
  exit 1
}

case "${1:-}" in
  create)
    case "${2:-}" in
      gemini)
        type=t3.micro
        image=/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64
        key=$(sed -n 's/^GEMINI_API_KEY=//p' ../gemini_backend/.env)
        aws ssm put-parameter --name "$GEMINI_KEY" --type SecureString --overwrite \
          --value "file://"<(printf %s "$key") >/dev/null
        ;;
      hy-simulmt)
        type=g6e.2xlarge
        image=/aws/service/deeplearning/ami/x86_64/base-oss-nvidia-driver-gpu-ubuntu-24.04/latest/ami-id
        ;;
      *) usage ;;
    esac
    image=$(aws ssm get-parameter --name "$image" --query Parameter.Value --output text)
    set_server "ServerEngine=$2" "ServerType=${3:-$type}" "ServerImage=$image"
    wait_until_ready
    ;;
  on)
    id=$(server_id)
    aws ec2 start-instances --instance-ids "$id" >/dev/null
    wait_until_ready
    ;;
  off)
    id=$(server_id)
    aws ec2 stop-instances --instance-ids "$id" >/dev/null
    echo "The server is off."
    ;;
  delete)
    set_server ServerType= ServerImage=
    aws ssm delete-parameter --name "$GEMINI_KEY" 2>/dev/null || true
    ;;
  *) usage ;;
esac
