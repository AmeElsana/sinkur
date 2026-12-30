#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
docker compose -f docker-compose.local.yml up --build -d --wait
echo "Sinkur is starting at http://localhost:3000. Refresh if the app is not ready yet."
if command -v open >/dev/null 2>&1; then open http://localhost:3000/setup; elif command -v xdg-open >/dev/null 2>&1; then xdg-open http://localhost:3000/setup >/dev/null 2>&1 || true; fi
