#!/usr/bin/env bash
# Brings the render service's copy of the code up to date (run by cron, see setup.sh).
set -euo pipefail
CODE="$(cd "$(dirname "$0")/../.." && pwd)"
before="$(git -C "$CODE" rev-parse HEAD)"
git -C "$CODE" fetch -q --depth 1 origin main
after="$(git -C "$CODE" rev-parse origin/main)"
if [ "$before" != "$after" ]; then
  git -C "$CODE" reset -q --hard origin/main
  docker restart aqar-render > /dev/null
  echo "$(date -u +%FT%TZ) updated to ${after:0:7}"
fi
