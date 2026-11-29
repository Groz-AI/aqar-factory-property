/* ============================================================
   AQAR FACTORY — page + data in one response (Vercel function)
   ------------------------------------------------------------
   middleware.js sends real visitors of the home / projects / units /
   cities pages here. The response is the normal static page with the
   lists those pages draw (the same rows /api/list serves) already
   inlined as window.__PRELOAD, just before store.js. store.js uses
   them instead of asking the network, so the cards are drawn as
   soon as the scripts run rather than ~0.3 s later.
   Cached on the CDN for 30 s (then stale-while-revalidate 2 min).
   Any failure answers with the plain static page, which loads its
   own data exactly as before.
   ============================================================ */

const { toArabicHtml, setLangSwitch, replaceContainerContents, applyHomeContent, loadDict, oneLanguage } = require('./_i18n-server.js');
const SchemaHelpers = require('../schema-helpers.js');

const SUPA_URL = 'https://api.aqar-factory.com';
const SUPA_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzkzNDE0OTE4LCJleHAiOjE5NTEwOTQ5MTh9.mD68-Zl0D11mxbFhuckIpEouBs3DPjjesSQjJ1ouj84';

// must stay in step with store.js's LIST_COLS and api/list.js
const COLS = {
  projects: 'id,slug,slug_ar,name,name_ar,category,city,location,country,year,status,tagline,cover,about,developer,developer_id,developer_logo,price,units,floors,area,handover,price_value,area_value,is_rental,lat,lng,gallery,sort_order,published,city_id,unit_types,consultants,is_featured,ready_to_move',
  units: 'id,slug,slug_ar,name,name_ar,type,badge,price,price_value,beds,baths,area,area_value,location,description,cover,gallery,project_id,city_id,lat,lng,sort_order,published,developer_id,developer,is_featured,ready_to_move',
  cities: '*', developers: '*', categories: '*', testimonials: '*'
};

// which lists each page draws from
const PAGE_TABLES = {
  '/': ['projects', 'units', 'cities', 'developers', 'testimonials', 'categories'],
  '/projects.html': ['projects', 'cities', 'developers', 'categories'],
  '/units.html': ['units', 'projects', 'cities', 'categories'],
  '/cities.html': ['cities', 'projects'],
  '/developers.html': ['developers', 'projects'],
  // no lists: these only need the Arabic text for visitors of /ar/ pages
  '/about.html': [], '/contact.html': [], '/blog.html': [], '/privacy.html': [], '/terms.html': []
};

// cards show at most 6 photos and the AI helper reads only the first
// paragraph / first 200 characters, so long fields are cut here (detail
// pages fetch their own full row)
function slimRows(t, rows) {
  if (!Array.isArray(rows)) return rows;
  if (t === 'projects') rows.forEach(r => {
    if (Array.isArray(r.gallery)) r.gallery = r.gallery.slice(0, 6);
    if (Array.isArray(r.about)) r.about = r.about.slice(0, 1).map(s => String(s).slice(0, 300));
  });
  if (t === 'units') rows.forEach(r => {
    if (Array.isArray(r.gallery)) r.gallery = r.gallery.slice(0, 6);
    if (typeof r.description === 'string') r.description = r.description.slice(0, 200);
  });
  return rows;
}

// city / developer rows go in without their long description columns on every
// page; /projects.html fetches the one it needs (projects.js renderIntro) the
// first time a city / developer filter is chosen
const SLIM_COLS = {
  cities: 'id,slug,name,name_ar,image,size,country,sort_order,published,created_at,updated_at',
  developers: 'id,slug,name,name_ar,logo,sort_order,published'
};

// ---- partial lists ------------------------------------------------------
// The home / units / cities pages only DRAW a few project / unit cards (or
// none) but need a few facts about every row (counts per city, filters,
// search bounds). Rows the page draws go in whole; every other row goes in
// with just those facts, and window.__PRELOAD_PARTIAL tells store.js the list
// is incomplete — store.js then hands these rows to the page's first paint
// (getProjects({quick:true})) and loads the complete list in the background.
const SLIM_KEYS = {
  // display texts (location, price, area) are left out: they come with the complete list
  projects: ['id', 'slug', 'slug_ar', 'name', 'name_ar', 'category', 'city', 'developer', 'developer_id', 'city_id',
    'sort_order', 'published', 'is_featured', 'ready_to_move', 'price_value', 'area_value', 'cover'],
  units: ['id', 'slug', 'slug_ar', 'name', 'name_ar', 'type', 'price_value', 'beds', 'area_value',
    'project_id', 'city_id', 'developer_id', 'sort_order', 'published', 'is_featured', 'ready_to_move', 'cover']
};
// which rows each page draws whole (index in sort order, row)
const none = () => false;
const PARTIAL = {
  '/': {
    projects: (r, i) => i < 4 || r.is_featured || r.ready_to_move,
    units: (r, i) => i < 8 || r.is_featured || r.ready_to_move
  },
  // the listing pages draw their cards in batches of 24 (projects.js / units.js BATCH):
  // the first batch arrives whole, the complete list loads right after first paint
  '/projects.html': { projects: (r, i) => i < 24 },
  '/units.html': { units: (r, i) => i < 24, projects: none },
  '/cities.html': { projects: none },
  '/developers.html': { projects: none }
};
// pages that use even fewer facts of a list than SLIM_KEYS (units.js reads
// project id / city, cities.js the city id, developers.js the developer)
const PAGE_KEYS = {
  // the home page draws only whole rows at first paint (a type chip waits for the complete list):
  // other rows feed the city counts, the type chips and the search box, which need no photo / flags
  '/': {
    projects: ['id', 'slug', 'slug_ar', 'name', 'name_ar', 'category', 'city', 'city_id', 'developer', 'developer_id', 'price_value', 'area_value'],
    units: ['id', 'slug', 'slug_ar', 'name', 'name_ar', 'type', 'price_value', 'beds', 'area_value', 'project_id', 'city_id', 'developer_id']
  },
  // projects.js / units.js draw only the first batch from these rows and wait for the
  // complete list before filtering, searching or sorting: the facet lists (categories,
  // cities, developers, types) and the counts are all the other rows are used for
  '/projects.html': { projects: ['id', 'slug', 'category', 'city', 'city_id', 'developer', 'developer_id'] },
  '/units.html': { units: ['id', 'slug', 'type', 'project_id', 'city_id'], projects: ['id', 'city', 'city_id', 'developer', 'developer_id'] },
  '/cities.html': { projects: ['id', 'city_id'] },
  '/developers.html': { projects: ['id', 'developer', 'developer_id'] }
};
function makePartial(t, rows, wholeIf, keys) {
  return rows.map((r, i) => {
    if (wholeIf(r, i)) return r;
    const o = {};
    (keys || SLIM_KEYS[t]).forEach(k => { if (r[k] !== undefined) o[k] = r[k]; });
    return o;
  });
}

async function fetchTable(t, page) {
  const cols = SLIM_COLS[t] || COLS[t];
  const r = await fetch(`${SUPA_URL}/rest/v1/${t}?select=${cols}&published=eq.true&order=sort_order.asc`,
    { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } });
  if (!r.ok) throw new Error('upstream ' + r.status);
  return slimRows(t, await r.json());
}

// the home page texts edited in the admin (content blocks hero / stats / cta)
async function homeContent() {
  const r = await fetch(`${SUPA_URL}/rest/v1/content_blocks?select=key,value&key=in.(hero,stats,cta)`,
    { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } });
  if (!r.ok) throw new Error('content ' + r.status);
  return Object.fromEntries((await r.json()).map(x => [x.key, x.value]));
}

// The home page's first cards (cities, latest projects, units) as plain HTML, so the page reads
// complete before - or without - the scripts. script.js draws its own cards over them.
const esc = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const shownImg = (ref, w) => !ref ? '' : /^https:\/\/pub-[a-z0-9]+\.r2\.dev\//.test(ref) ? `/api/img?u=${encodeURIComponent(ref)}&w=${w}`
  : /^https?:\/\//.test(ref) ? ref : `https://images.unsplash.com/photo-${ref}?auto=format&fit=crop&w=${w}&q=80`;

// the first hero photo is in the page itself (script.js keeps it and adds the others):
// the admin's hero pictures, or else the cities' pictures - the same order the script uses
function heroPhoto(html, hero, cities) {
  const chosen = (hero && Array.isArray(hero.images) ? hero.images.filter(Boolean) : [])[0] || ((cities || []).find(c => c.image) || {}).image;
  return chosen ? html.replace(/<img class="hero-slide active"[^>]*>/, () => `<img class="hero-slide active" src="${esc(shownImg(chosen, 1600))}" alt="" width="1600" height="900" fetchpriority="high">`) : html;
}

async function homeCards(html, data, ar) {
  const dict = ar ? await loadDict() : {};
  const tr = (s) => (ar && s && (dict[s] || dict[String(s).trim()])) || s || '';
  const pre = ar ? '/ar' : '';
  // a text typed with both languages ("English | العربية") shows the page's one, as the scripts do
  const own = (s) => oneLanguage(s, ar);
  const nameOf = (x) => own((ar && x.name_ar) || x.name || '');
  const detail = (kind, x) => `${pre}/${kind}/${encodeURIComponent(String((ar && x.slug_ar) || x.slug || '').replace(/^\/+|\/+$/g, ''))}`;
  const cardImg = (x, w) => `<div class="project-img"><img class="pg-slide active" src="${esc(shownImg((x.gallery && x.gallery[0]) || x.cover, w))}" alt="${esc(nameOf(x))}" width="900" height="600" loading="lazy"></div>`;
  const card = (kind, x, tag, text, foot) => `<a class="project" href="${detail(kind, x)}">${cardImg(x, 900)}<div class="project-body"><span class="project-tag">${esc(tr(tag))}</span><h3>${esc(nameOf(x))}</h3><p>${esc(own(text))}</p><div class="project-foot"><span>${esc(own(foot))}</span></div></div></a>`;
  const projects = data.projects || [];
  const cities = data.cities || [];
  html = heroPhoto(html, data.hero, cities);
  const cityById = new Map(cities.map(c => [c.id, c]));
  const cityName = (x) => (ar && cityById.get(x.city_id) && cityById.get(x.city_id).name_ar) || tr(x.city);
  let out = html;
  if (cities.length) {
    const count = {};
    projects.forEach(p => { if (p.city_id) count[p.city_id] = (count[p.city_id] || 0) + 1; });
    out = replaceContainerContents(out, 'cityGrid', cities.map(c => {
      const n = count[c.id] || 0;
      const size = c.size === 'big' ? ' big' : c.size === 'wide' ? ' wide' : '';
      const w = size ? 900 : 700;
      const href = n ? `${pre}/city/${encodeURIComponent(SchemaHelpers.entityUrlSlug(c))}` : `${pre}/projects.html`;
      const label = ar ? (n === 1 ? 'مشروع واحد' : `${n} مشروع`) : (n === 1 ? '1 Project' : `${n} Projects`);
      return `<a class="city-card${size}" href="${href}"><img class="city-card-img" src="${esc(shownImg(c.image, w))}" alt="${esc(nameOf(c))}" width="${w}" height="${Math.round(w * 0.72)}" loading="lazy"><div class="city-meta"><h3>${esc(own((ar && c.name_ar) || tr(c.name)))}</h3><p>${esc(tr(c.country))}</p></div><span class="city-count">${esc(label)}</span></a>`;
    }).join(''));
  }
  const whole = (rows) => rows.filter(x => x.name && x.slug && (x.cover || (x.gallery && x.gallery[0])));
  const projectCard = (p) => card('project', p, p.category, (ar ? '' : p.tagline) || '', cityName(p));
  const unitCard = (u) => card('unit', u, u.type, u.area || '', tr(u.location));
  const units = data.units || [];
  if (whole(projects).length) {
    out = replaceContainerContents(out, 'projectList', whole(projects.slice(0, 4)).map(projectCard).join(''));
  }
  if (whole(units).length) {
    out = replaceContainerContents(out, 'unitList', whole(units.slice(0, 8)).map(unitCard).join(''));
  }
  // "Featured" and "Ready to move": the projects, then the units, switched on in the admin (as
  // renderHomePicks in script.js). A section with nothing switched on stays hidden.
  for (const [section, list, flag] of [['featured', 'featuredList', 'is_featured'], ['readynow', 'readyList', 'ready_to_move']]) {
    const picks = whole(projects.filter(p => p[flag])).map(projectCard).concat(whole(units.filter(u => u[flag])).map(unitCard));
    if (!picks.length) continue;
    out = replaceContainerContents(out, list, picks.join(''))
      .replace(new RegExp(`(<section\\b[^>]*\\bid="${section}"[^>]*?)\\s+hidden>`), '$1>');
  }
  return out;
}

module.exports = async function handler(req, res) {
  const page = String((req.query && req.query.page) || '/');
  const tables = PAGE_TABLES[page];
  if (!tables) { res.statusCode = 400; res.end('bad page'); return; }
  const ar = String((req.query && req.query.lang) || '') === 'ar';

  let html = '';
  try {
    // 'x-mw-static-fetch' makes middleware.js serve the raw file instead of
    // rewriting this very request back here
    const staticRes = await fetch(`https://www.aqar-factory.com${page}`, { headers: { 'x-mw-static-fetch': '1' } });
    if (!staticRes.ok) { res.statusCode = staticRes.status; res.end(await staticRes.text()); return; }
    html = await staticRes.text();
  } catch (_) {
    res.statusCode = 502; res.end('<!DOCTYPE html><title>Aqar Factory</title>'); return;
  }

  // Arabic visitors: the page arrives in Arabic (title, headings, text),
  // not English that the browser translates afterwards
  if (ar) {
    try {
      html = await toArabicHtml(html);
    } catch (_) { /* keep the English source; i18n.js translates it in the browser */ }
  }
  // the hero, call-to-action and lead texts the admin wrote, in the page's language
  let content = {};
  if (page === '/') {
    try { content = await homeContent(); html = applyHomeContent(html, content, ar); } catch (_) { /* script.js applies them */ }
  }

  // canonical + hreflang in the first HTML (i18n.js writes the same values
  // later; this is for anything that reads the raw page)
  if (!/rel="canonical"/.test(html)) {
    const enU = 'https://www.aqar-factory.com' + page;
    const arU = 'https://www.aqar-factory.com' + (page === '/' ? '/ar' : '/ar' + page);
    const own = ar ? arU : enU;
    html = html.replace('</head>', () => `<link rel="canonical" href="${own}">
<link rel="alternate" hreflang="en" href="${enU}">
<link rel="alternate" hreflang="ar" href="${arU}">
<link rel="alternate" hreflang="x-default" href="${enU}">
</head>`);
  }

  // the language switch leads to this same page in the other language
  html = setLangSwitch(html, ar, page, page === '/' ? '/ar' : '/ar' + page);

  let out = html, cache = 'public, max-age=0, s-maxage=10';
  if (!tables.length) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=120');
    res.statusCode = 200;
    res.end(html);
    return;
  }
  try {
    const rows = await Promise.all(tables.map(t => fetchTable(t, page)));
    if (page === '/') {
      try { html = await homeCards(html, Object.assign(Object.fromEntries(tables.map((t, i) => [t, rows[i]])), { hero: content.hero }), ar); out = html; } catch (_) { /* keep the static cards */ }
    }
    const data = {}, partial = {};
    tables.forEach((t, i) => {
      if (!Array.isArray(rows[i]) || !rows[i].length) return;
      const rule = PARTIAL[page] && PARTIAL[page][t];
      if (rule) { data[t] = makePartial(t, rows[i], rule, PAGE_KEYS[page] && PAGE_KEYS[page][t]); partial[t] = 1; } else data[t] = rows[i];
    });
    // "<" escaped so no row can close the script tag; the JSON is valid JS
    const json = JSON.stringify(data).split('<').join('\\u003c');
    const tag = '<script>window.__PRELOAD=' + json + ';' + (Object.keys(partial).length ? 'window.__PRELOAD_PARTIAL=' + JSON.stringify(partial) + ';' : '') + '</script>\n';
    const anchor = '<script src="store.js"></script>';
    if (html.includes(anchor)) { out = html.replace(anchor, () => tag + anchor); cache = 'public, max-age=0, s-maxage=30, stale-while-revalidate=120'; }
  } catch (_) { /* plain static page */ }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.statusCode = 200;
  res.end(out);
};

// the crawler version of the home page (api/bot-render.js) shows the same cards and first hero photo
module.exports.homeForCrawlers = async (html, content, ar) => {
  const [projects, units, cities] = await Promise.all(['projects', 'units', 'cities'].map(t => fetchTable(t, '/')));
  return homeCards(html, { projects, units, cities, hero: content && content.hero }, ar);
};
