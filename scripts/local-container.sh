#!/usr/bin/env bash
set -euo pipefail
cd /app
# Existing scripts expect the env file to exist; container env is authoritative.
touch .env
export TENANT_BOOTSTRAP_SECRET="$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')"
pnpm db:migrate
export DEV_TENANT_ID="$(pnpm --silent db:bootstrap | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{let j=s.split(/\r?\n/).find(x=>x.startsWith("{"));if(!j)process.exit(1);console.log(JSON.parse(j).tenantId)})')"
test -n "$DEV_TENANT_ID"
pnpm --filter @sinkur/api start &
api=$!
pnpm --filter @sinkur/web start --hostname 0.0.0.0 &
web=$!
trap 'kill "$api" "$web" 2>/dev/null || true' EXIT INT TERM
wait -n "$api" "$web"
