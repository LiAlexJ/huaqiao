#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

check_free() {
  if (: <"/dev/tcp/127.0.0.1/$2") 2>/dev/null; then
    echo "Port $2 ($1) is already in use. Stop whatever is using it, then run this again."
    exit 1
  fi
}

start() {
  local label=$1 dir=$2
  shift 2
  (cd "$dir" && exec "$@") </dev/null 2>&1 | sed "s/^/$(printf '%-7s' "$label") | /" &
}

stop() {
  local job
  for job in $(jobs -p); do
    kill -- "-$job" 2>/dev/null || true
  done
  wait 2>/dev/null
}

check_free storage 4567
check_free api 7071
check_free web 5173
if [ -n "${GEMINI:-}" ]; then
  check_free gemini 7000
  BACKEND=(--backend ws://127.0.0.1:7000)
elif [ -n "${ENGINE:-}" ]; then
  BACKEND=(--engine "$ENGINE")
fi
if [ -n "${BACKEND:-}" ]; then
  check_free proxy 8080
  export VITE_PROXY_URL=ws://127.0.0.1:8080/connect
fi

for app in session_function web_app; do
  if [ "$app/package-lock.json" -nt "$app/node_modules/.package-lock.json" ]; then
    (cd "$app" && npm ci)
  fi
done

set -m
trap exit HUP INT TERM
trap stop EXIT
echo "Starting everything. Open http://localhost:5173, and press Ctrl+C here to stop."
start storage session_function npm run storage
start api session_function npm run dev
if [ -n "${GEMINI:-}" ]; then
  start gemini gemini_backend bash -c 'set -a; . ./.env; exec cargo run'
fi
if [ -n "${BACKEND:-}" ]; then
  start proxy proxy cargo run -- "${BACKEND[@]}"
fi
start web web_app npm run dev
wait
