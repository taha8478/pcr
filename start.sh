#!/usr/bin/env sh
# Linux / macOS: start the local server and open the app.   chmod +x start.sh   then   ./start.sh
# Extra arguments are passed on, e.g.  ./start.sh --lan   (reachable from your phone on the same network)
cd "$(dirname "$0")" || exit 1
URL="http://localhost:8080/"

open_browser() {
  sleep 1
  if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1
  elif command -v open >/dev/null 2>&1; then open "$URL"
  fi
}

if command -v node >/dev/null 2>&1; then
  open_browser &
  exec node scripts/serve.mjs "$@"
elif command -v python3 >/dev/null 2>&1; then
  echo "Node.js not found - using Python instead (the --lan option is not available)."
  open_browser &
  exec python3 -m http.server 8080
else
  echo "Please install Node.js (https://nodejs.org) or Python 3." >&2
  exit 1
fi
