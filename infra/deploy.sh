#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

STACK=huaqiao
export AWS_REGION=us-east-2 AWS_PAGER=""

output() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

echo "Building..."
npm --prefix web_app run build
rm -rf session_function/dist
npm --prefix session_function run build
cargo build --release --manifest-path proxy/Cargo.toml
cargo build --release --manifest-path gemini_backend/Cargo.toml

echo "Creating or updating the $STACK stack..."
aws cloudformation deploy --stack-name "$STACK" --template-file infra/stack.yaml \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset

echo "Uploading the session API..."
TEMP=$(mktemp -d)
trap 'rm -rf "$TEMP"' EXIT
(cd session_function && zip -qr "$TEMP/api.zip" package.json dist -x dist/local.js)
FUNCTION=$(output Function)
aws lambda update-function-code --function-name "$FUNCTION" --zip-file "fileb://$TEMP/api.zip" >/dev/null
aws lambda wait function-updated-v2 --function-name "$FUNCTION"

echo "Uploading the server files..."
FILES=$(output ServerFiles)
aws s3 cp proxy/target/release/proxy "s3://$FILES/proxy" --no-progress
aws s3 cp gemini_backend/target/release/gemini_backend "s3://$FILES/gemini_backend" --no-progress
aws s3 cp infra "s3://$FILES" --recursive --exclude "*" --include "setup-*.sh" --no-progress

echo "Uploading the site..."
BUCKET=$(output Bucket)
aws s3 sync web_app/dist/assets "s3://$BUCKET/assets" --no-progress --cache-control "public, max-age=31536000, immutable"
aws s3 sync web_app/dist "s3://$BUCKET" --exclude "assets/*" --no-progress --cache-control no-cache

echo "Live at $(output Url)"
