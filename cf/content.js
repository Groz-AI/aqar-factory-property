/* ============================================================
   AQAR FACTORY — what the published content looks like right now
   ------------------------------------------------------------
   For each table the public pages are made from: how many rows visitors
   see, and when the newest of them changed. The build records this; the
   publisher (cf/serve.js) compares it to know when a new build is due.
   A count also catches deleting or unpublishing, which leave no new date.
   ============================================================ */
// [table, has a "published" column, its date column]
const TABLES = [
  ['projects', true], ['units', true], ['blog_posts', true], ['cities', true], ['developers', true],
  ['market_updates', true], ['testimonials', true], ['categories', true], ['content_blocks', false],
  ['slug_redirects', false, 'created_at']
];

async function contentState(base, key, fetchImpl = fetch) {
  const counts = {};
  let newest = '';
  await Promise.all(TABLES.map(async ([table, published, column = 'updated_at']) => {
    const r = await fetchImpl(`${base}/rest/v1/${table}?select=${column}&order=${column}.desc.nullslast&limit=1${published ? '&published=eq.true' : ''}`,
      { headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact' } });
    if (!r.ok) throw new Error(`${table}: HTTP ${r.status}`);
    const total = Number(String(r.headers.get('content-range') || '').split('/')[1]);
    if (!Number.isFinite(total)) throw new Error(`${table}: no row count`);
    counts[table] = total;
    const row = (await r.json())[0];
    if (row && row[column] && (!newest || Date.parse(row[column]) > Date.parse(newest))) newest = row[column];
  }));
  return { counts, newest };
}

module.exports = { contentState, TABLES };
