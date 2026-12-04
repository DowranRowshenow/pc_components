#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR" || exit 1

PORT=8787
URL="http://localhost:${PORT}"

open_default_browser() {
  local target="$1"
  if [ "$(uname -s)" = "Darwin" ]; then
    open "$target" >/dev/null 2>&1 &
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$target" >/dev/null 2>&1 &
  elif command -v gio >/dev/null 2>&1; then
    gio open "$target" >/dev/null 2>&1 &
  elif command -v sensible-browser >/dev/null 2>&1; then
    sensible-browser "$target" >/dev/null 2>&1 &
  fi
}

echo "Starting PC Components Ranker server on ${URL} ..."
open_default_browser "$URL"

if command -v node >/dev/null 2>&1; then
  exec node server.mjs
elif command -v python3 >/dev/null 2>&1; then
  exec python3 server.py --no-open
else
  echo "Error: Neither 'node' nor 'python3' was found in PATH." >&2
  exit 1
fi
