#!/bin/sh
# Builds web/heisenbleed.wasm and prints its size. Needs Blood 0.0.28, clang 16+ and wasm-ld.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
PATH="$HOME/.blood/bin:$HOME/.local/blood:$PATH"

if [ -z "${BLOOD_WASM_LD:-}" ] && ! command -v wasm-ld >/dev/null; then
  BLOOD_WASM_LD=/opt/homebrew/opt/lld/bin/wasm-ld
  export BLOOD_WASM_LD
fi

cd "$root/engine"
blood build heisenbleed --target wasm32-unknown-unknown --emit cdylib --release -o "$root/web/heisenbleed.wasm"

raw=$(wc -c < "$root/web/heisenbleed.wasm" | tr -d ' ')
packed=$(gzip -9 -c "$root/web/heisenbleed.wasm" | wc -c | tr -d ' ')
echo "heisenbleed.wasm: $raw bytes, $packed gzipped (limit 81920)"
[ "$packed" -le 81920 ]
