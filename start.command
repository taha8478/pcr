#!/usr/bin/env sh
# macOS: double-click this file in Finder (first time: right-click → Open, and run  chmod +x start.command  once).
cd "$(dirname "$0")" || exit 1
exec sh ./start.sh "$@"
