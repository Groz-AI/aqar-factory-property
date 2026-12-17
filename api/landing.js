/* ============================================================
   AQAR FACTORY — city / developer landing pages (Vercel function)
   ------------------------------------------------------------
   /city/<slug>, /developer/<slug> and their /ar/ twins (rewrites in
   vercel.json). One real URL per city and per developer, each with
   its own title, description, heading, canonical, hreflang and
   structured data, plus the list of its projects as plain links.

   The body is the normal projects page: the project list, the
   filters and the city / developer text are drawn by projects.js,
   which starts with this city or developer already selected
   (window.__LANDING). The list data is inlined (window.__PRELOAD) so
   there is no wait, exactly as api/preload.js does for the lists.
   Unknown names answer 404, and so does a city without any published project
   (a developer without projects gets a short noindex page instead).
   ============================================================ */

const SchemaHelpers = require('../schema-helpers.js');
const { toArabicHtml, setLangSwitch } = require('./_i18n-server.js');

const SITE = 'https://www.aqar-factory.com';
const SUPA_URL = 'https://api.aqar-factory.com';
const SUPA_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzkzNDE0OTE4LCJleHAiOjE5NTEwOTQ5MTh9.mD68-Zl0D11mxbFhuckIpEouBs3DPjjesSQjJ1ouj84';

// same slim columns as api/preload.js
const PROJECT_COLS = 'id,slug,slug_ar,name,name_ar,category,city,location,country,year,status,tagline,cover,about,developer,developer_id,developer_logo,price,units,floors,area,handover,price_value,area_value,is_rental,lat,lng,gallery,sort_order,published,city_id,unit_types,consultants,is_featured,ready_to_move';

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// [text](address) links in the admin-written city / developer text -> plain text
const plain = (s) => String(s || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s);

async function rest(table, select) {
  const r = await fetch(`${SUPA_URL}/rest/v1/${table}?select=${select}&published=eq.true&order=sort_order.asc`,
    { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } });
  if (!r.ok) throw new Error(table + ' ' + r.status);
  return r.json();
}

function notFound(res, ar) {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
  res.end(`<!DOCTYPE html><html lang="${ar ? 'ar' : 'en'}"${ar ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${ar ? 'الصفحة غير موجودة' : 'Page not found'}</title></head><body><p>${ar ? 'هذه الصفحة غير متاحة.' : 'This page is not available.'} <a href="${SITE}${ar ? '/ar' : '/'}">Aqar Factory</a></p></body></html>`);
}

module.exports = async function handler(req, res) {
  const q = req.query || {};
  const kind = q.kind === 'developer' ? 'developer' : 'city';
  const slug = String(q.slug || '').trim();
  const ar = String(q.lang || '') === 'ar';
  if (!slug) return notFound(res, ar);

  let cities, developers, projects, everyProject, categories, html;
  try {
    [cities, developers, projects, categories] = await Promise.all([
      rest('cities', '*'), rest('developers', '*'), rest('projects', PROJECT_COLS + ',published_en'), rest('categories', '*')
    ]);
    // the English page counts and shows only what is published in English
    everyProject = projects;
    if (!ar) projects = projects.filter(SchemaHelpers.onEnglishSite);
    const staticRes = await fetch(`${SITE}/projects.html`, { headers: { 'x-mw-static-fetch': '1' } });
    if (!staticRes.ok) throw new Error('static ' + staticRes.status);
    html = await staticRes.text();
  } catch (_) {
    res.statusCode = 502; res.setHeader('Cache-Control', 'no-store'); res.end('temporarily unavailable'); return;
  }

  const list = kind === 'city' ? cities : developers;
  // the stored slug first; rows without one (before the slug column exists)
  // answer to the slug derived from their name
  let ent = list.find(e => e && e.slug && e.slug === slug) || list.find(e => e && !e.slug && e.name && SchemaHelpers.entitySlug(e.name) === slug);
  if (!ent) {
    // a slug this city / developer used to have: send the visitor (and Google) to the current address
    try {
      const table = kind === 'city' ? 'cities' : 'developers';
      const r = await fetch(`${SUPA_URL}/rest/v1/slug_redirects?select=row_id&table_name=eq.${table}&old_slug=eq.${encodeURIComponent(slug)}`,
        { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } });
      const rows = r.ok ? await r.json() : [];
      const moved = rows[0] && list.find(e => e.id === rows[0].row_id);
      if (moved) {
        res.statusCode = 301;
        res.setHeader('Location', `${SITE}${ar ? '/ar' : ''}/${kind}/${encodeURIComponent(SchemaHelpers.entityUrlSlug(moved))}`);
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300');
        res.end();
        return;
      }
    } catch (_) { /* fall through to 404 */ }
  }
  const mine = ent ? SchemaHelpers.entityProjects(kind, ent, projects) : [];
  // a city without projects has no page; a developer without projects does (it is listed on the
  // developers page as soon as it is created in the admin) - it just says so, and is not offered to Google
  if (!ent || (!mine.length && kind !== 'developer')) return notFound(res, ar);

  const slugNow = SchemaHelpers.entityUrlSlug(ent);
  const name = (ar && ent.name_ar) || ent.name;
  const own = `${SITE}${ar ? '/ar' : ''}/${kind}/${encodeURIComponent(slugNow)}`;
  const enUrl = `${SITE}/${kind}/${encodeURIComponent(slugNow)}`;
  const arUrl = `${SITE}/ar/${kind}/${encodeURIComponent(slugNow)}`;
  const n = mine.length;
  // offered to Google only when it has its own text (300+ characters) and 3+ projects, per language
  const indexableEn = SchemaHelpers.landingIndexable(ent, n, false, kind);
  const indexableAr = SchemaHelpers.landingIndexable(ent, n, true, kind);
  const indexable = ar ? indexableAr : indexableEn;

  // text written in the admin (page title / heading / search description) wins
  // over the standard wording; empty fields keep the standard wording
  const custom = (en, arKey) => String((ar ? ent[arKey] : ent[en]) || '').trim();
  const title = custom('seo_title', 'seo_title_ar') || (kind === 'city'
    ? (ar ? `مشاريع عقارية في ${name} | Aqar Factory` : `Real Estate Projects in ${name} | Aqar Factory`)
    : (ar ? `مشاريع ${name} | Aqar Factory` : `${name} Projects | Aqar Factory`));
  const customH1 = custom('seo_h1', 'seo_h1_ar');
  const h1Html = customH1 ? esc(customH1) : (kind === 'city'
    ? (ar ? `مشاريع في <em>${esc(name)}</em>` : `Projects in <em>${esc(name)}</em>`)
    : (ar ? `مشاريع <em>${esc(name)}</em>` : `<em>${esc(name)}</em> Projects`));
  const intro = clip(plain(ar ? (ent.description_ar || '') : (ent.description || '')), 155);
  const generic = (kind === 'developer' && n === 0)
    ? (ar ? `${name} من المطورين الذين نتعامل معهم. سنضيف مشاريعه هنا قريباً على Aqar Factory.`
          : `${name} is one of the developers we work with. Its projects will be listed here soon on Aqar Factory.`)
    : kind === 'city'
    ? (ar ? `تصفح ${n} مشروعاً عقارياً في ${name}: الأسعار وخطط السداد والمطورون على Aqar Factory.`
          : `Browse ${n} real estate project${n === 1 ? '' : 's'} in ${name}: prices, payment plans and developers on Aqar Factory.`)
    : (ar ? `تصفح ${n} مشروعاً من مشاريع ${name}: الأسعار وخطط السداد والمواقع على Aqar Factory.`
          : `Browse ${n} project${n === 1 ? '' : 's'} by ${name}: prices, payment plans and locations on Aqar Factory.`);
  const customDesc = custom('seo_description', 'seo_description_ar');
  const description = customDesc || (intro.length >= 60 ? intro : generic);

  const projName = (p) => (ar && p.name_ar) || p.name;
  const projPath = (p) => `${ar ? '/ar' : ''}/project/${encodeURIComponent(String((ar && p.slug_ar) || p.slug || '').replace(/^\/+|\/+$/g, ''))}`;

  const jsonLd = { '@context': 'https://schema.org', '@graph': [
    ...(n ? [{ '@type': 'CollectionPage', name: title, description, url: own, inLanguage: ar ? 'ar' : 'en',
      mainEntity: { '@type': 'ItemList', numberOfItems: n,
        itemListElement: mine.slice(0, 50).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + projPath(p), name: projName(p) })) } }] : []),
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: ar ? 'الرئيسية' : 'Home', item: SITE + (ar ? '/ar' : '/') },
      { '@type': 'ListItem', position: 2, name: ar ? 'المشاريع' : 'Projects', item: `${SITE}${ar ? '/ar' : ''}/projects.html` },
      { '@type': 'ListItem', position: 3, name, item: own } ] }
  ] };

  try { if (ar) html = await toArabicHtml(html); } catch (_) { /* keep English; i18n.js translates it */ }
  // a city with nothing published in English has no English page: the switch leads to the city list
  const english = kind === 'developer' || SchemaHelpers.entityProjects(kind, ent, everyProject.filter(SchemaHelpers.onEnglishSite)).length > 0;
  html = setLangSwitch(html, ar, english ? enUrl : `${SITE}/cities.html`, arUrl);

  // hreflang only when BOTH language versions are offered to Google
  const alternates = (indexableEn && indexableAr)
    ? `<link rel="alternate" hreflang="en" href="${esc(enUrl)}">\n<link rel="alternate" hreflang="ar" href="${esc(arUrl)}">\n<link rel="alternate" hreflang="x-default" href="${esc(enUrl)}">\n`
    : '';
  const head =
    `<link rel="canonical" href="${esc(own)}">\n` + alternates +
    (indexable ? '' : `<meta name="robots" content="noindex,follow">\n`) +
    `<meta property="og:type" content="website">\n<meta property="og:site_name" content="Aqar Factory">\n<meta property="og:title" content="${esc(title)}">\n<meta property="og:description" content="${esc(description)}">\n<meta property="og:url" content="${esc(own)}">\n` +
    `<script type="application/ld+json" id="ldJson">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>\n</head>`;

  // the page's own relative file links (store.js, styles…) must keep resolving from the site root
  let page = html
    .replace(/<head>/, '<head>\n<base href="/">')
    .replace(/<title[^>]*>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${esc(description)}">`)
    .replace('</head>', () => head);
  // a city's own photo is the banner from the first paint (projects.js renderHero draws it too, later),
  // so the picture the visitor waits for is the one that stays
  if (kind === 'city' && ent.image) {
    const shownPhoto = (w) => {
      const ref = String(ent.image);
      if (/^https:\/\/pub-[a-z0-9]+\.r2\.dev\//.test(ref)) return `/api/img?u=${encodeURIComponent(ref)}&w=${w}`;
      return /^https?:\/\//.test(ref) ? ref : `https://images.unsplash.com/photo-${ref}?auto=format&fit=crop&w=${w}&q=80`;
    };
    page = page.replace(/(<section class="subpage-hero" style=")[^"]*(")/, (m, a, b) => `${a}--bg:url('${esc(shownPhoto(1600))}');--bg-phone:url('${esc(shownPhoto(961))}')${b}`);
  }
  // heading: the name is already in the HTML (data-i18n-html is dropped so
  // i18n.js leaves this heading alone)
  page = page.replace(/<h1 data-i18n-html="projects.hero.title">[\s\S]*?<\/h1>/, () => `<h1>${h1Html}</h1>`);
  // breadcrumb: Home / Projects / <name>
  page = page.replace(/<b data-i18n>(Projects|المشاريع)<\/b>/, (m, t) => `<a href="/projects.html" data-i18n>${t}</a><span>/</span><b>${esc(name)}</b>`);
  // the project links as plain HTML for anything that does not run scripts;
  // projects.js replaces the grid's content as soon as it draws the cards
  const links = `<ul style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden">${mine.map(p => `<li><a href="${esc(projPath(p))}">${esc(projName(p))}</a></li>`).join('')}</ul>`;
  page = page.replace(/(<div class="projects-grid" id="projectsGrid">)/, (m) => m + links);

  // The page needs full rows only for what it draws first: this city's / developer's own text and
  // its first batch of cards (BATCH = 24 in projects.js). Every other city / developer comes in without
  // its long text (projects.js asks for it the first time one is chosen), every other project with just
  // the facts the filters and counts use, and window.__PRELOAD_PARTIAL tells store.js the project list is
  // incomplete (the same arrangement as api/preload.js for /projects.html). This keeps the first HTML
  // at ~100 KB instead of ~850 KB.
  const firstBatch = new Set(mine.slice(0, 24).map(p => p.id));
  const pick = (row, cols) => { const o = {}; cols.forEach(k => { if (row[k] !== undefined) o[k] = row[k]; }); return o; };
  const slimProjects = projects.map(p => {
    if (firstBatch.has(p.id)) {
      const r = Object.assign({}, p);
      if (Array.isArray(r.gallery)) r.gallery = r.gallery.slice(0, 6);
      if (Array.isArray(r.about)) r.about = r.about.slice(0, 1).map(s => String(s).slice(0, 300));
      return r;
    }
    // the same facts api/preload.js sends for the rows /projects.html does not draw at first
    return pick(p, ['id', 'slug', 'category', 'city', 'city_id', 'developer', 'developer_id']);
  });
  const slimCities = cities.map(c => (kind === 'city' && c.id === ent.id) ? c
    : pick(c, ['id', 'slug', 'name', 'name_ar', 'image', 'size', 'country', 'sort_order', 'published', 'created_at', 'updated_at']));
  const slimDevelopers = developers.map(d => (kind === 'developer' && d.id === ent.id) ? d
    : pick(d, ['id', 'slug', 'name', 'name_ar', 'logo', 'sort_order', 'published']));
  const json = JSON.stringify({ projects: slimProjects, cities: slimCities, developers: slimDevelopers, categories }).split('<').join('\\u003c');
  const landing = JSON.stringify({ kind, name: ent.name, empty: n === 0 }).split('<').join('\\u003c');
  const tag = `<script>window.__LANDING=${landing};window.__PRELOAD=${json};window.__PRELOAD_PARTIAL={"projects":1};</script>\n`;
  const anchor = '<script src="store.js"></script>';
  if (page.includes(anchor)) page = page.replace(anchor, () => tag + anchor);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
  res.end(page);
};
