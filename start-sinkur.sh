#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
ROOT="$(pwd)"
VERSION=v22.24.0
case "$(uname -s)" in Darwin) OS=darwin; STATE="${HOME}/Library/Application Support/Sinkur";; Linux) OS=linux; STATE="${XDG_DATA_HOME:-$HOME/.local/share}/sinkur";; *) echo 'Use Start-Sinkur.cmd on Windows.'; exit 1;; esac
case "$(uname -m)" in x86_64|amd64) ARCH=x64;; arm64|aarch64) ARCH=arm64;; *) echo 'Unsupported CPU architecture.'; exit 1;; esac
STATE="${SINKUR_DATA_DIR:-$STATE}"
RT="$STATE/runtime"
NAME="node-$VERSION-$OS-$ARCH"
NODE="$RT/$NAME/bin/node"
mkdir -p "$RT"
if [ ! -x "$NODE" ]; then
  echo 'Preparing private Sinkur runtime (first launch only)...'
  BASE="https://nodejs.org/dist/$VERSION"
  ARCHIVE="$NAME.tar.gz"
  TMP="$RT/$ARCHIVE"
  EXPECTED="$(curl --fail --silent --show-error --location "$BASE/SHASUMS256.txt" | awk -v name="$ARCHIVE" '$2 == name {print $1}')"
  [ -n "$EXPECTED" ] || { echo 'Unable to verify runtime checksum.'; exit 1; }
  curl --fail --show-error --location "$BASE/$ARCHIVE" -o "$TMP"
  if command -v sha256sum >/dev/null 2>&1; then ACTUAL="$(sha256sum "$TMP" | awk '{print $1}')"; else ACTUAL="$(shasum -a 256 "$TMP" | awk '{print $1}')"; fi
  [ "$ACTUAL" = "$EXPECTED" ] || { echo 'Runtime checksum mismatch; no files executed.'; exit 1; }
  tar -xzf "$TMP" -C "$RT"
  rm -f "$TMP"
fi
TOOLS="$RT/tools"
PNPM="$TOOLS/node_modules/pnpm/bin/pnpm.cjs"
if [ ! -f "$PNPM" ] || [ ! -d "$TOOLS/node_modules/embedded-postgres" ]; then
  echo 'Preparing package installer...'
  mkdir -p "$TOOLS"
  "$NODE" "$RT/$NAME/lib/node_modules/npm/bin/npm-cli.js" install --prefix "$TOOLS" --cache "$RT/npm-cache" --no-save --no-audit --no-fund pnpm@9.15.0 embedded-postgres@16.16.0-beta.19
fi
export PATH="$RT/$NAME/bin:$PATH"
export SINKUR_DATA_DIR="$STATE"
export NEXT_TELEMETRY_DISABLED=1
export XDG_DATA_HOME="$RT/data"
export XDG_CACHE_HOME="$RT/cache"
exec "$NODE" "$ROOT/scripts/local-launcher.mjs" "$PNPM"
