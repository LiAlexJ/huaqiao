#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

STACK="${1:-huaqiao}"
API=../session_function
export AWS_REGION=us-east-2 AWS_PAGER=""

output() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

echo "Building..."
npm run build
rm -rf "$API/dist"
npm --prefix "$API" run build

echo "Creating or updating the $STACK stack..."
aws cloudformation deploy --stack-name "$STACK" --template-file infra/site.yaml \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset

echo "Uploading the session API..."
TEMP=$(mktemp -d)
trap 'rm -rf "$TEMP"' EXIT
(cd "$API" && zip -qr "$TEMP/api.zip" package.json dist -x dist/local.js)
FUNCTION=$(output Function)
aws lambda update-function-code --function-name "$FUNCTION" --zip-file "fileb://$TEMP/api.zip" >/dev/null
aws lambda wait function-updated-v2 --function-name "$FUNCTION"

echo "Uploading dist/..."
BUCKET=$(output Bucket)
aws s3 sync dist/assets "s3://$BUCKET/assets" --no-progress --cache-control "public, max-age=31536000, immutable"
aws s3 sync dist "s3://$BUCKET" --exclude "assets/*" --no-progress --cache-control no-cache

echo "Live at $(output Url)"
