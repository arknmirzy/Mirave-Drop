#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js tidak ditemukan. Silakan install Node.js >= 18 terlebih dahulu."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "[INFO] Menginstall dependensi..."
  npm install
fi

PORT="${PORT:-3030}"
URL="http://localhost:${PORT}"

# Auto-open browser in background (macOS & Linux)
(
  sleep 1.2
  if [ "$(uname -s)" = "Darwin" ]; then
    open "$URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi
) &

node server.js
