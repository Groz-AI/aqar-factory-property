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
const ASK_AGAIN = 60;    // seconds: how long "is it published, when was it changed" is kept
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

async function read(db, { ar, kind, slug, path }) {
  const table = TABLE[kind];
  const value = clean(slug);
  const filter = TWO_SLUGS[kind]
    ? `or=(${encodeURIComponent(`slug.eq."${value}",slug_ar.eq."${value}"`)})`
    : `slug=eq.${encodeURIComponent(value)}`;
  const row = (await ask(db, `${table}?select=id,updated_at&published=eq.true&${filter}&limit=1`))[0];
  if (row) {
    let stamp = row.updated_at || '';
    // a city's / developer's page lists its projects, so a change to one of them changes the page
    if (kind === 'city' || kind === 'developer') {
      const latest = (await ask(db, `projects?select=updated_at&published=eq.true&${kind}_id=eq.${encodeURIComponent(row.id)}&order=updated_at.desc&limit=1`))[0];
      if (latest && latest.updated_at && Date.parse(latest.updated_at) > Date.parse(stamp || 0)) stamp = latest.updated_at;
    }
    return { published: true, stamp };
  }
  // not there: was it renamed? then its old address leads to the new one
  if (kind !== 'market_update') {
    const old = (await ask(db, `slug_redirects?select=row_id&table_name=eq.${table}&old_slug=eq.${encodeURIComponent(value)}&limit=1`))[0];
    const now = old && (await ask(db, `${table}?select=slug${TWO_SLUGS[kind] ? ',slug_ar' : ''}&published=eq.true&id=eq.${encodeURIComponent(old.row_id)}&limit=1`))[0];
    const next = now && String((ar && now.slug_ar) || now.slug || '').replace(/^\/+|\/+$/g, '');
    const to = next && `${ar ? '/ar' : ''}/${kind}/${next}`;
    if (to && to !== path) return { published: false, movedTo: encodeURI(to) };
  }
  return { published: false };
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
