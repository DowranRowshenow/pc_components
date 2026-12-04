#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR" || exit 1

PORT=8787
URL="http://localhost:${PORT}"
SERVER_PID=""
SERVER_STARTED_BY_US=0

check_health() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 1 "${URL}/api/health" >/dev/null 2>&1
    return $?
  elif command -v node >/dev/null 2>&1; then
    node -e "fetch('${URL}/api/health',{signal:AbortSignal.timeout(1000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1
    return $?
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('${URL}/api/health',timeout=1).status==200 else 1)" >/dev/null 2>&1
    return $?
  fi
  return 1
}

request_shutdown() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 2 "${URL}/__shutdown__" >/dev/null 2>&1 || true
  elif command -v node >/dev/null 2>&1; then
    node -e "fetch('${URL}/__shutdown__',{signal:AbortSignal.timeout(2000)}).catch(()=>{})" >/dev/null 2>&1 || true
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c "import urllib.request; urllib.request.urlopen('${URL}/__shutdown__',timeout=2)" >/dev/null 2>&1 || true
  fi
}

cleanup() {
  if [ "$SERVER_STARTED_BY_US" -eq 1 ]; then
    request_shutdown
    if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
      sleep 0.3
      kill "$SERVER_PID" 2>/dev/null || true
    fi
  fi
}
trap cleanup EXIT INT TERM

# 1. Start local server if not already running
if ! check_health; then
  if command -v node >/dev/null 2>&1; then
    node server.mjs >/dev/null 2>&1 &
    SERVER_PID=$!
    SERVER_STARTED_BY_US=1
  elif command -v python3 >/dev/null 2>&1; then
    python3 server.py --no-open >/dev/null 2>&1 &
    SERVER_PID=$!
    SERVER_STARTED_BY_US=1
  else
    echo "Error: Neither 'node' nor 'python3' was found in PATH." >&2
    exit 1
  fi

  for _ in $(seq 1 25); do
    sleep 0.2
    if check_health; then
      break
    fi
  done
fi

# 2. Locate Chromium-based browser for standalone App / WebView mode
OS_NAME="$(uname -s)"
BROWSER_BIN=""

if [ "$OS_NAME" = "Darwin" ]; then
  for candidate in \
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" \
    "/Applications/Chromium.app/Contents/MacOS/Chromium" \
    "$HOME/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" \
    "$HOME/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "$HOME/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" \
    "$HOME/Applications/Chromium.app/Contents/MacOS/Chromium"
  do
    if [ -x "$candidate" ]; then
      BROWSER_BIN="$candidate"
      break
    fi
  done
  PROFILE_DIR="$HOME/Library/Application Support/PC_Components_RankerProfile"
else
  for candidate in \
    microsoft-edge \
    microsoft-edge-stable \
    google-chrome \
    google-chrome-stable \
    chromium \
    chromium-browser \
    brave-browser \
    vivaldi
  do
    if command -v "$candidate" >/dev/null 2>&1; then
      BROWSER_BIN="$(command -v "$candidate")"
      break
    fi
  done
  PROFILE_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/PC_Components_RankerProfile"
fi

# Fallback to default browser if no Chromium-based browser is found
if [ -z "$BROWSER_BIN" ]; then
  if [ "$OS_NAME" = "Darwin" ]; then
    open "$URL" >/dev/null 2>&1 &
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 &
  elif command -v gio >/dev/null 2>&1; then
    gio open "$URL" >/dev/null 2>&1 &
  fi

  if [ "$SERVER_STARTED_BY_US" -eq 1 ] && [ -n "$SERVER_PID" ]; then
    echo "Opened ${URL} in default browser. Press Ctrl+C to stop the server."
    wait "$SERVER_PID"
  fi
  exit 0
fi

# 3. Launch browser in standalone App / WebView mode with persistent profile
mkdir -p "$PROFILE_DIR"
"$BROWSER_BIN" \
  --user-data-dir="$PROFILE_DIR" \
  --app="$URL" \
  --window-size=1280,860 \
  --no-first-run \
  >/dev/null 2>&1 &
BROWSER_PID=$!

# Give browser a moment to spawn before watching
sleep 2

# 4. Watch app window; shut down local relay cleanly when closed
while true; do
  if kill -0 "$BROWSER_PID" 2>/dev/null; then
    sleep 2
    continue
  fi
  if command -v pgrep >/dev/null 2>&1 && pgrep -f "$PROFILE_DIR" >/dev/null 2>&1; then
    sleep 2
    continue
  fi
  break
done
