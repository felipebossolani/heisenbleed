#!/bin/sh
# Runs every check. The groups do not depend on each other, so they run side by side.
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
PATH="$HOME/.blood/bin:$HOME/.local/blood:$PATH"
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT

(cd "$root/engine" && blood check && blood lint && blood test) > "$logs/engine" 2>&1 &
engine=$!
(cd "$root" && node --test --test-reporter=dot tests/engine.test.mjs tests/copy.test.mjs) > "$logs/node" 2>&1 &
node=$!
(cd "$root" && node --test --test-reporter=spec tests/browser.test.mjs) > "$logs/browser" 2>&1 &
browser=$!

failed=0
for group in engine node browser; do
  eval "pid=\$$group"
  if wait "$pid"; then echo "ok      $group"; else echo "FAILED  $group"; cat "$logs/$group"; failed=1; fi
done
exit $failed
