# Live render and publish service

Pages are built ahead of time. Between builds, the site's router asks the database about the row
behind a page; a page that changed, or is new, is drawn by this service (`cf/serve.js`) on the
site's own server. The service also asks for a new build when published content changed (edits
paused for 5 minutes, last build at least 2 hours old).

Without the service the site still works: unpublished pages answer 404, and changed pages show the
built copy until the next build.

## Set up (once)

1. On the server:

       git clone --depth 1 https://github.com/Groz-AI/aqar-factory-property.git ~/aqar-site
       bash ~/aqar-site/cf/server/setup.sh

2. In `~/aqar/Caddyfile`, inside the `api.aqar-factory.com` block:

       handle_path /_render/* {
           reverse_proxy aqar-render:8790
       }

   then `docker restart aqar-caddy-1`. Check: `https://api.aqar-factory.com/_render/health`.

3. Cloudflare Pages, project settings, variables (production): `RENDER_URL` =
   `https://api.aqar-factory.com/_render`, and the secret `RENDER_KEY` = the value in
   `~/aqar/render.env`. Redeploy.

4. Publishing: put the Pages deploy hook address after `DEPLOY_HOOK=` in `~/aqar/render.env`,
   then run `setup.sh` again.

Never copy the key or the hook address into the repository.

## Check

    docker logs --tail 50 aqar-render      # one line per drawn page and per build request
    curl https://api.aqar-factory.com/_render/health

Pages carry `x-build-time` (last build) and, for item pages, `x-page-source`:
`built`, `live` (drawn by this service), `outdated` (changed, but the service did not answer),
`template` (new, service not set up) or `database` (not published: 404).
