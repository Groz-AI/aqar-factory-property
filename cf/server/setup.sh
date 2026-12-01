#!/usr/bin/env bash
# Starts (or restarts) the live render and publish service (cf/serve.js) on the site's server.
# Safe to run again, for example after changing the settings file:
#   bash ~/aqar-site/cf/server/setup.sh
set -euo pipefail

REPO=https://github.com/Groz-AI/aqar-factory-property.git
CODE="$HOME/aqar-site"
ENV_FILE="$HOME/aqar/render.env"
CADDY="${CADDY_CONTAINER:-aqar-caddy-1}"

[ -d "$CODE/.git" ] || git clone -q --depth 1 "$REPO" "$CODE"
git -C "$CODE" fetch -q --depth 1 origin main
git -C "$CODE" reset -q --hard origin/main

# settings: a random key the first time; the deploy hook address is typed in by the owner
if [ ! -f "$ENV_FILE" ]; then
  mkdir -p "$(dirname "$ENV_FILE")"
  (umask 077; printf 'RENDER_KEY=%s\nDEPLOY_HOOK=\n' "$(openssl rand -hex 32)" > "$ENV_FILE")
  echo "Created $ENV_FILE"
fi

# the same network as the web server, so it can reach the service by name
NETWORK="$(docker inspect "$CADDY" -f '{{range $name, $_ := .NetworkSettings.Networks}}{{println $name}}{{end}}' | head -n 1)"
docker rm -f aqar-render > /dev/null 2>&1 || true
docker run -d --name aqar-render --restart unless-stopped --network "$NETWORK" \
  --env-file "$ENV_FILE" --memory 256m --read-only --user node --log-opt max-size=5m --log-opt max-file=3 \
  -v "$CODE":/site:ro -w /site node:22-alpine node cf/serve.js > /dev/null

# new code reaches the service within 10 minutes of a push
LINE="*/10 * * * * bash $CODE/cf/server/update.sh >> $HOME/aqar/render-update.log 2>&1"
{ crontab -l 2> /dev/null | grep -v 'cf/server/update.sh' || true; echo "$LINE"; } | crontab -

sleep 4
docker logs --tail 5 aqar-render
# "ok": true means it reaches both the database and the live site
docker exec aqar-render node -e "fetch('http://127.0.0.1:8790/health').then((r) => r.text()).then(console.log).catch((e) => console.log(e.message))"
