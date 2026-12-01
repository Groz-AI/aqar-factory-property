/* ============================================================
   AQAR FACTORY — live render and publish service (runs on the site's own server)
   ------------------------------------------------------------
   node cf/serve.js          no packages needed (Node 22 or newer)

   1. Draws one page, from the database as it is now, with the same code as
      the site build: used when a row changed, or was added, after the last
      build. The site's router (functions/_middleware.js) asks for it:
        GET /page?path=/ar/project/x&variant=visitor|bot     (header x-render-key)
        GET /health
   2. Asks for a new build when published content changed: edits have paused
      for 5 minutes and the last build is at least 2 hours old.

   Settings (environment):
     RENDER_KEY    required; the same value as in the Cloudflare Pages settings
     DEPLOY_HOOK   the Pages deploy hook address; without it nothing is published
     PORT          8790
     BUILD_DATA    address of the build's render-data.json (for tests)
     SUPA_URL      another database address (for tests)
     CHECK_SECONDS how often to look for changes (300)
   ============================================================ */
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { ROOT, SITE, ownFile, invoke, createFinisher } = require('./render.js');
const { contentState } = require('./content.js');

const PORT = Number(process.env.PORT || 8790);
const KEY = process.env.RENDER_KEY || '';
const HOOK = process.env.DEPLOY_HOOK || '';
const BUILD_DATA = process.env.BUILD_DATA || `${SITE}/_img/render-data.json`;
const CHECK = Number(process.env.CHECK_SECONDS || 300) * 1000;
const QUIET = Number(process.env.QUIET_SECONDS || 300) * 1000;   // wait until editing pauses, so several changes go out together
const GAP = Number(process.env.GAP_SECONDS || 7200) * 1000;      // at most 12 builds a day (the free plan allows 500 a month)
const config = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8');
const DB = config.match(/url:\s*"([^"]+)"/)[1];
const DB_KEY = config.match(/anonKey:\s*"([^"]+)"/)[1];
// the commit this copy of the code is at, read from git's own files (the container has no git)
const COMMIT = (() => {
  const git = (f) => fs.readFileSync(path.join(ROOT, '.git', f), 'utf8').trim();
  try {
    const head = git('HEAD');
    if (!head.startsWith('ref: ')) return head;
    try { return git(head.slice(5)); } catch (_) { return (git('packed-refs').split('\n').find((l) => l.endsWith(' ' + head.slice(5))) || '').split(' ')[0]; }
  } catch (_) { return ''; }
})();
const log = (...a) => console.log(new Date().toISOString(), ...a);

if (!KEY) { console.error('RENDER_KEY is not set'); process.exit(1); }

/* ---------- network: the site's own files come from this folder, the database is asked every time ---------- */
const realFetch = global.fetch;
async function netFetch(url, opts = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await realFetch(url, { ...opts, signal: AbortSignal.timeout(5000) });
      if (r.status >= 500 && attempt < 1) throw new Error('status ' + r.status);
      return r;
    } catch (e) {
      if (attempt >= 1) throw e;
    }
  }
}
const elsewhere = (url) => (process.env.SUPA_URL && url.startsWith(DB) ? process.env.SUPA_URL + url.slice(DB.length) : url);
global.fetch = async (input, opts) => {
  const url = String((input && input.url) || input);
  return ownFile(url) || netFetch(elsewhere(url), opts);
};

/* ---------- what the live site's last build knows (photo copies, build time, content) ---------- */
let build = null, checkedAt = 0, tag = '';
const finishing = { manifest: {}, dims: {}, shares: {}, shareImage: false, filters: null, filterRedirect: null };
const { finishHtml } = createFinisher(finishing);
async function loadBuild() {
  if (build && Date.now() - checkedAt < 60000) return build;
  try {
    const r = await netFetch(BUILD_DATA, tag && build ? { headers: { 'If-None-Match': tag } } : {});
    if (r.status === 200) {
      const next = await r.json();
      if (!next.builtAt || !next.manifest) throw new Error('not build data');
      Object.assign(finishing, { manifest: next.manifest, dims: next.dims, shares: next.shares, shareImage: next.shareImage, filters: next.filters });
      build = next;
      tag = r.headers.get('etag') || '';
    } else if (r.status !== 304) throw new Error('HTTP ' + r.status);
    checkedAt = Date.now();
  } catch (e) {
    log('build data not read:', e.message);
  }
  return build;
}

/* ---------- one page ---------- */
const api = (n) => require(path.join(ROOT, 'api', n + '.js'));
const handlers = { detail: api('bot-render'), landing: api('landing'), market: api('market-update') };
const PAGE = /^(\/ar)?\/(project|unit|blog|city|developer|market_update)\/([^/?#]+)$/;

async function draw(pagePath, variant) {
  const m = pagePath.match(PAGE);
  if (!m) return { status: 400 };
  if (!(await loadBuild())) return { status: 503 };
  const [, ar, kind, slug] = m;
  const lang = ar ? 'ar' : 'en';
  const bot = variant === 'bot';
  let r, crawler = false;
  if (kind === 'project' || kind === 'unit' || kind === 'blog') {
    crawler = bot;
    r = await invoke(handlers.detail, `/api/bot-render?mode=detail&kind=${kind}&slug=${encodeURIComponent(slug)}&lang=${lang}&${bot ? 'rich' : 'shell'}=1`);
    // "database not reached" comes back as the empty template, to be kept only seconds: not a page
    if (/s-maxage=10\b/.test(r.headers['cache-control'] || '')) return { status: 503 };
  } else if (kind === 'market_update') {
    r = await invoke(handlers.market, '/api/market-update', { slug, lang: ar ? 'ar' : undefined });
  } else {
    r = await invoke(handlers.landing, '/api/landing', { kind, slug, lang: ar ? 'ar' : undefined });
  }
  if (r.status === 200) return { status: 200, body: finishHtml(r.body, crawler) };
  if (r.status >= 300 && r.status < 400 && r.headers.location) return { status: 301, location: r.headers.location };
  return { status: r.status === 404 ? 404 : 503 };
}

/* ---------- asking for a build ---------- */
let askedAt = 0, lastCheck = null;
async function publishIfDue() {
  try {
    checkedAt = 0;
    const data = await loadBuild();
    if (!data || !data.content || !Object.keys(data.content.counts || {}).length) return;
    const now = await contentState(elsewhere(DB), DB_KEY, netFetch);
    const built = Date.parse(data.builtAt);
    const newer = !!now.newest && Date.parse(now.newest) > built;
    const recounted = Object.keys(now.counts).filter((t) => now.counts[t] !== data.content.counts[t]);
    lastCheck = { at: new Date().toISOString(), changed: newer || recounted.length > 0 };
    if (!lastCheck.changed) return;
    if (newer && Date.now() - Date.parse(now.newest) < QUIET) return;       // still being edited
    if (Date.now() - Math.max(built, askedAt) < GAP) return;                 // built (or asked) recently
    const r = await netFetch(HOOK, { method: 'POST' });
    askedAt = Date.now();
    log(r.ok ? 'build requested' : 'build request refused: HTTP ' + r.status, newer ? 'newest change ' + now.newest : '', recounted.join(','));
  } catch (e) {
    log('publish check failed:', e.message);
  }
}
if (/^https?:\/\//.test(HOOK)) setInterval(publishIfDue, CHECK);

/* ---------- the web server ---------- */
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
function answer(res, status, headers, body) {
  res.writeHead(status, { 'x-aqar-render': '1', 'Cache-Control': 'no-store', ...headers });
  res.end(body || '');
}
(async () => {
  finishing.filterRedirect = (await import(require('url').pathToFileURL(path.join(__dirname, 'shared.mjs')).href)).filterRedirect;
  http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://render');
      // (the web server in front may keep a prefix: /_render/page)
      const route = url.pathname.replace(/^\/_render(?=\/)/, '');
      if (req.method !== 'GET') return answer(res, 405, {});
      if (route === '/health') {
        const data = await loadBuild();
        const database = await netFetch(`${elsewhere(DB)}/rest/v1/categories?select=id&limit=1`, { headers: { apikey: DB_KEY, Authorization: `Bearer ${DB_KEY}` } })
          .then((r) => r.ok).catch(() => false);
        const ok = !!data && database;
        return answer(res, ok ? 200 : 503, { 'Content-Type': 'application/json' }, JSON.stringify({ ok, database, siteData: !!data, commit: COMMIT, siteCommit: data && data.commit, builtAt: data && data.builtAt,
          publishing: /^https?:\/\//.test(HOOK), lastCheck, askedAt: askedAt ? new Date(askedAt).toISOString() : null }));
      }
      if (route !== '/page') return answer(res, 404, {});
      if (!same(String(req.headers['x-render-key'] || ''), KEY)) return answer(res, 403, {});
      const started = Date.now();
      const page = await draw(url.searchParams.get('path') || '', url.searchParams.get('variant'));
      log(page.status, url.searchParams.get('variant'), url.searchParams.get('path'), `${Date.now() - started}ms`);
      if (page.status === 200) return answer(res, 200, { 'Content-Type': 'text/html; charset=utf-8' }, page.body);
      return answer(res, page.status, page.location ? { Location: encodeURI(decodeURI(page.location)) } : {});
    } catch (e) {
      log('error', req.url, e.message);
      answer(res, 500, {});
    }
  }).listen(PORT, () => log(`render service on port ${PORT}, code ${COMMIT.slice(0, 7) || 'unknown'}, publishing ${/^https?:\/\//.test(HOOK) ? 'on' : 'off'}`));
})();
