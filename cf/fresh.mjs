/* ============================================================
   AQAR FACTORY — pages between two builds (used by functions/_middleware.js)
   ------------------------------------------------------------
   Pages are built ahead of time, so before one is sent the router asks the
   database about its row: is it still published, and was it changed since
   the build? A changed or new page is drawn by the live render service
   (cf/serve.js, on the site's own server). Both answers are kept for a short
   while, per Cloudflare data center, so the database is not asked on every
   visit. When the database or the service does not answer, nothing is taken
   down: the built page is sent as before.
   ============================================================ */
import { normalizePath } from './shared.mjs';

const ASK_AGAIN = 60;   // seconds: how long "is it published, when was it changed" is kept
const LIVE_FOR = 300;    // seconds: how long a freshly drawn page is kept

const ITEM = /^(\/ar)?\/(project|unit|blog|city|developer|market_update)\/([^/]+)$/;
const TABLE = { project: 'projects', unit: 'units', blog: 'blog_posts', city: 'cities', developer: 'developers', market_update: 'market_updates' };
const TWO_SLUGS = { project: true, unit: true };

// "/ar/project/x" -> { ar, kind: 'project', slug: 'x' }; null for any other address
export function itemOf(path) {
  const m = path.match(ITEM);
  return m ? { path, ar: !!m[1], kind: m[2], slug: m[3] } : null;
}

// an answer kept in this data center's cache for a while; "make" runs when there is none
async function kept(context, name, make) {
  const store = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(new URL('/__kept?' + encodeURIComponent(name), context.request.url).toString());
  const hit = store && await store.match(key).catch(() => null);
  if (hit) return hit;
  const fresh = await make();
  if (store) context.waitUntil(store.put(key, fresh.clone()).catch(() => {}));
  return fresh;
}
const keepable = (body, seconds, headers) => new Response(body, { headers: { ...headers, 'Cache-Control': 'public, max-age=' + seconds } });

async function ask(db, query) {
  let r;
  try {
    r = await fetch(`${db.url}/rest/v1/${query}`,
      { headers: { apikey: db.key, Authorization: `Bearer ${db.key}` }, signal: AbortSignal.timeout(3000) });
  } catch (e) { e.outage = true; throw e; }
  if (!r.ok) throw Object.assign(new Error(query.split('?')[0] + ' ' + r.status), { outage: r.status >= 500 });
  return r.json();
}

// an address typed into a database filter: quotes and backslashes cannot be part of one
const clean = (v) => v.replace(/["\\]/g, '');

// the address a row answers to now, in one language
function addressOf(kind, ar, row) {
  const slug = String((ar && row.slug_ar) || row.slug || '').replace(/^\/+|\/+$/g, '');
  return slug && `${ar ? '/ar' : ''}/${kind}/${slug}`;
}

async function read(db, { ar, kind, slug, path }) {
  const table = TABLE[kind];
  const value = clean(slug);
  const filter = TWO_SLUGS[kind]
    ? `or=(${encodeURIComponent(`slug.eq."${value}",slug_ar.eq."${value}"`)})`
    : `slug=eq.${encodeURIComponent(value)}`;
  const slugs = TWO_SLUGS[kind] ? ',slug,slug_ar' : '';
  // a project / unit not published in English has no English address
  const inLanguage = TWO_SLUGS[kind] && !ar ? '&published_en=eq.true' : '';
  const row = (await ask(db, `${table}?select=id,updated_at${slugs}&published=eq.true${inLanguage}&${filter}&limit=1`))[0];
  if (row) {
    // reached by the other language's spelling: each language has one address
    const own = TWO_SLUGS[kind] && addressOf(kind, ar, row);
    if (own && own !== path) return { published: false, movedTo: encodeURI(own) };
    let stamp = row.updated_at || '';
    // a city's / developer's page lists its projects, so a change to one of them changes the page
    if (kind === 'city' || kind === 'developer') {
      const latest = (await ask(db, `projects?select=updated_at&published=eq.true&${kind}_id=eq.${encodeURIComponent(row.id)}&order=updated_at.desc&limit=1`))[0];
      if (latest && latest.updated_at && Date.parse(latest.updated_at) > Date.parse(stamp || 0)) stamp = latest.updated_at;
    }
    return { published: true, stamp };
  }
  // not there: was it renamed? then its old address leads to the new one
  const old = (await ask(db, `slug_redirects?select=row_id&table_name=eq.${table}&old_slug=eq.${encodeURIComponent(value)}&limit=1`))[0];
  const now = old && (await ask(db, `${table}?select=slug${slugs}&published=eq.true${inLanguage}&id=eq.${encodeURIComponent(old.row_id)}&limit=1`))[0];
  const to = now && addressOf(kind, ar, now);
  if (to && to !== path) return { published: false, movedTo: encodeURI(to) };
  return { published: false };
}

// Where an address finally leads, so a visitor is redirected once and never along a chain. In order:
// the handwritten rules (tables.redirects), the database (renames), and what the build saw
// (tables.moved, only when the database has nothing to say).
// -> { path, hops, search, permanent, row } (row: the database's answer for that final address)
//    | { external } for a rule that leaves the site | { loop: true } when the rules go in a circle
export async function settle(context, db, tables, start) {
  const has = (map, key) => !!map && Object.prototype.hasOwnProperty.call(map, key);
  const here = new URL(context.request.url);
  const seen = new Set([start]);
  let path = start, search = '', hops = 0, permanent = false;
  for (;;) {
    let next = null, row;
    if (has(tables.redirects, path)) next = tables.redirects[path];
    else {
      const item = itemOf(path);
      row = item ? await lookup(context, db, item) : undefined;
      if (row && row.movedTo) next = row.movedTo;
      else if (!(row && row.published) && has(tables.moved, path)) next = tables.moved[path];
    }
    if (!next) return { path, hops, search, permanent, row };
    const to = new URL(next, here);
    if (to.host !== here.host) return { external: to.toString() };
    const at = normalizePath(to.pathname);
    if (seen.has(at) || hops >= 5) return { loop: true };
    permanent = hops === 0 && (tables.permanent || []).includes(path);
    seen.add(at);
    path = at;
    if (to.search) search = to.search;
    hops++;
  }
}

// { published: true, stamp } | { published: false, movedTo? } | null when the database did not answer
export async function lookup(context, db, item) {
  const store = typeof caches !== 'undefined' ? caches.default : null;
  const outage = new Request(new URL('/__kept?database-away', context.request.url).toString());
  try {
    const answer = await kept(context, 'row ' + item.path, async () => {
      // right after the database failed to answer, pages are sent without waiting for it again
      if (store && await store.match(outage).catch(() => null)) throw new Error('database away');
      return keepable(JSON.stringify(await read(db, item)), ASK_AGAIN, { 'Content-Type': 'application/json' });
    });
    return await answer.json();
  } catch (e) {
    if (store && e.outage) context.waitUntil(store.put(outage, keepable('1', 20, {})).catch(() => {}));
    return null;
  }
}

// the page drawn now by the render service: { status: 200, body } | { status: 301, to } |
// { status: 404 } | null when there is no service or it did not answer properly
export async function drawLive(context, path, variant, version) {
  const { RENDER_URL, RENDER_KEY } = context.env;
  if (!RENDER_URL) return null;
  try {
    const answer = await kept(context, `page ${variant} ${path} ${version}`, async () => {
      const r = await fetch(`${RENDER_URL.replace(/\/+$/, '')}/page?variant=${variant}&path=${encodeURIComponent(path)}`,
        { headers: { 'x-render-key': RENDER_KEY || '' }, redirect: 'manual', signal: AbortSignal.timeout(8000) });
      // only the service itself carries this header: an error page of the web server must not pass for a page
      const to = r.headers.get('location') || '';
      if (r.headers.get('x-aqar-render') !== '1' || !(r.status === 200 || r.status === 404 || (r.status === 301 && to))) throw new Error('renderer ' + r.status);
      // the page is passed on as it arrives: reading it here would cost processing time
      return keepable(r.status === 200 ? r.body : '', r.status === 404 ? ASK_AGAIN : LIVE_FOR,
        { 'x-live-status': String(r.status), 'x-live-to': to });
    });
    return { status: Number(answer.headers.get('x-live-status')), to: answer.headers.get('x-live-to'), body: answer.body };
  } catch (_) {
    return null;
  }
}
