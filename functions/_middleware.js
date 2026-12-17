/* ============================================================
   AQAR FACTORY — Cloudflare Pages router
   ------------------------------------------------------------
   Every page is built in advance (cf/build.js), so this function mostly
   picks which file to send: the visitor version or the crawler version, or
   a redirect. For a project, unit, article, city, developer or market
   update it first asks the database (cf/fresh.mjs): gone → 404, changed or
   new since the build → drawn now by the render service (cf/serve.js),
   otherwise the built file. It does no drawing itself, so it stays far
   below the 10 ms CPU limit. Static files (css, js, images, sitemap, admin)
   never reach it (see _routes.json written by the build).

   Every page says when the site was built (x-build-time); item pages also
   say where they came from (x-page-source: built, live, outdated, template).
   ============================================================ */
import gen from '../cf/generated.json';
import { isBot, normalizePath, pageKey, oldQueryRedirect, filterRedirect } from '../cf/shared.mjs';
import { itemOf, lookup, drawLive, settle } from '../cf/fresh.mjs';

const database = (env) => ({ url: env.DB_URL || gen.supabase.url, key: gen.supabase.key });
const redirect = (url, to, status = 301) => Response.redirect(new URL(to, url.origin).toString(), status);

function html(body, status, extra) {
  const h = new Headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate', Vary: 'User-Agent, Sec-Fetch-Mode' });
  if (extra) Object.entries(extra).forEach(([k, v]) => h.set(k, v));
  return new Response(body, { status, headers: h });
}

// a stored file, or null when there is none. While a new version is going live a read can
// fail for a moment: try once more, and never mistake that failure for "no such page"
async function asset(env, url, path) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await env.ASSETS.fetch(new URL(path, url.origin).toString());
      if (r.status === 200) return r;
      if (r.status < 500) return null;
      throw new Error('stored file ' + r.status);
    } catch (e) {
      if (attempt > 1) throw e;
    }
  }
}

const unavailable = () => new Response('temporarily unavailable', { status: 503, headers: { 'Retry-After': '300', 'Cache-Control': 'no-store' } });

export async function onRequest(context) {
  let res;
  try { res = await route(context); } catch (_) { res = unavailable(); }
  // browsers keep using https for this site, as on the previous host
  const out = new Response(res.body, res);
  out.headers.set('Strict-Transport-Security', 'max-age=63072000');
  if (/^text\/html/.test(out.headers.get('Content-Type') || '')) out.headers.set('x-build-time', gen.builtAt);
  return out;
}

// a project / unit / article / city / developer / market update page: the database decides first
async function itemPage(context, url, item, extra, known) {
  const { request, env } = context;
  const { path, ar, kind } = item;
  const from = (source, more) => ({ ...extra, ...more, 'x-page-source': source });
  const missing = () => html(ar ? gen.notFound.ar : gen.notFound.en, 404, from('database'));
  const row = known !== undefined ? known : await lookup(context, database(env), item);
  // not published (or never existed): gone, even if a built copy of it is still stored somewhere
  if (row && !row.published) return row.movedTo ? redirect(url, row.movedTo + url.search) : missing();

  const bot = isBot(request.headers);
  const key = await pageKey(path);
  const stored = (bot && await asset(env, url, '/_b/' + key)) || await asset(env, url, '/_p/' + key);
  // saved after the build started (two minutes of slack for the clocks)
  const changed = !!row && Date.parse(row.stamp) > Date.parse(gen.builtAt) - 120000;
  if (stored && !changed) return html(stored.body, 200, from('built'));

  if (row) {
    const live = await drawLive(context, path, bot ? 'bot' : 'visitor', `${row.stamp} ${gen.builtAt}`);
    if (live && live.status === 200) return html(live.body, 200, from('live'));
    if (live && live.status === 301) { const to = new URL(live.to, url.origin); return redirect(url, to.pathname + to.search); }
    if (live) return missing();
  }
  // the render service is away (or not set up): the stored copy, if there is one
  if (stored) return html(stored.body, 200, from(changed ? 'outdated' : 'built'));

  // new since the last build, with no way to draw it
  if (!row) return unavailable();   // not even known to exist: try again shortly
  // with a render service, a crawler is asked to come back rather than be given an empty page
  if (env.RENDER_URL && bot) return unavailable();
  if (kind === 'project' || kind === 'unit' || kind === 'blog') {
    const template = await asset(env, url, '/_t/' + (ar ? 'ar-' : '') + kind);
    return template ? html(template.body, 200, from('template', { 'X-Robots-Tag': 'noindex' })) : missing();
  }
  if (kind === 'market_update') return redirect(url, (ar ? '/ar' : '') + '/market_update', 302);
  const entity = await fetch(`${env.DB_URL || gen.supabase.url}/rest/v1/${kind === 'city' ? 'cities' : 'developers'}?select=name&published=eq.true&slug=eq.${encodeURIComponent(item.slug)}&limit=1`,
    { headers: { apikey: gen.supabase.key, Authorization: `Bearer ${gen.supabase.key}` } });
  if (!entity.ok) return unavailable();
  const found = (await entity.json())[0];
  return found ? redirect(url, `${ar ? '/ar' : ''}/projects.html?${kind}=${encodeURIComponent(found.name)}`, 302) : missing();
}

async function route(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = normalizePath(url.pathname);

  if (path.startsWith('/api/')) return next();
  // the stored copies are not addresses of their own
  if (/^\/(_p|_b|_t)(\/|$)/.test(path)) return html(gen.notFound.en, 404, { 'X-Robots-Tag': 'noindex' });

  // the *.pages.dev preview address must not compete with the real domain in search results
  const preview = url.hostname.endsWith('.pages.dev');
  const extra = preview ? { 'X-Robots-Tag': 'noindex, nofollow' } : null;
  // the bare domain goes to www (when the bare domain also points here)
  if (url.hostname === 'aqar-factory.com') return Response.redirect('https://www.aqar-factory.com' + url.pathname + url.search, 301);

  if (path === '/ar/admin' || path.startsWith('/ar/admin/')) return redirect(url, path === '/ar/admin' ? '/admin/login.html' : path.slice(3) + url.search, 308);
  // old ?id= and filter addresses, renamed or moved pages, doubled slashes: one redirect, to the end
  const single = path.replace(/\/{2,}/g, '/');
  const old = oldQueryRedirect(single, url.searchParams) || filterRedirect(single, url.searchParams, gen.filters);
  const asked = old ? new URL(old, url.origin) : null;
  const end = await settle(context, database(env), gen, asked ? normalizePath(asked.pathname) : single);
  if (end.external) return redirect(url, end.external);
  // an old ?id= / ?slug= address of a page that does not exist (any more): 404 right away, not a redirect to a 404
  if (asked && end.row && !end.row.published && !end.loop) return html((single === '/ar' || single.startsWith('/ar/')) ? gen.notFound.ar : gen.notFound.en, 404);
  if (!end.loop && (asked || end.hops)) {
    const to = end.path.split('/').map(encodeURIComponent).join('/');
    return redirect(url, to + (end.search || (asked ? asked.search : url.search)), end.permanent ? 308 : 301);
  }
  // one address per page: "/x/" -> "/x", "/x//y" -> "/x/y" (leading slashes are collapsed so it stays on this site)
  if (single !== path || (url.pathname.length > 1 && url.pathname.endsWith('/'))) {
    return redirect(url, '/' + url.pathname.replace(/\/{2,}/g, '/').replace(/^\/+|\/+$/g, '') + url.search, single !== path ? 301 : 308);
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') return next();

  const ar = path === '/ar' || path.startsWith('/ar/');
  // the page templates are not addresses of their own
  if (/^(?:\/ar)?\/(project|unit|blog-post|market-update)$/.test(path)) return html(ar ? gen.notFound.ar : gen.notFound.en, 404);
  const item = itemOf(path);
  if (item) return itemPage(context, url, item, extra, end.row);

  const key = await pageKey(path);
  if (isBot(request.headers)) {
    const b = await asset(env, url, '/_b/' + key);
    if (b) return html(b.body, 200, extra);
  }
  const p = await asset(env, url, '/_p/' + key);
  if (p) return html(p.body, 200, extra);

  // a plain .html file (Pages itself would answer it with a redirect to the address without .html)
  if (path.endsWith('.html')) {
    const file = await asset(env, url, path.slice(0, -5));
    if (file) return html(file.body, 200, extra);
  }
  const res = await next();
  if (res.status === 404) return html(ar ? gen.notFound.ar : gen.notFound.en, 404);
  return res;
}
