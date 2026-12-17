/* ============================================================
   AQAR FACTORY — bot-served content (Vercel serverless function)
   ------------------------------------------------------------
   middleware.js REWRITES every bot-like request for a detail page or
   one of the static/listing pages here — a rewrite, not a redirect, so
   the URL the bot/crawler sees never changes. All of the bot-vs-real-
   browser DECISION logic (User-Agent/Sec-Fetch-Mode checks, the
   hardcoded RENAMED old-slug map, the old ?id=/?slug= redirects) still
   lives entirely in middleware.js, completely unchanged — this file
   only builds the actual response for a request middleware has ALREADY
   decided is bot-like.

   WHY THIS IS A SEPARATE FUNCTION, NOT INLINE IN MIDDLEWARE: Vercel's
   CDN only ever caches a response produced by a real Function or a
   static asset — a Node.js Middleware Response is NEVER cached
   regardless of what Cache-Control header it sets. Confirmed live: two
   back-to-back identical bot requests when this logic lived directly
   in middleware.js each got a fresh `X-Vercel-Id` and zero
   `X-Vercel-Cache` header, while api/sitemap.js's identical setup (a
   plain Vercel Function) shows real `X-Vercel-Cache: HIT` with a
   growing `Age`. That meant every single bot/AI-crawler/preview-bot hit
   re-ran the full Supabase fetch (up to 5 REST calls for a richMode
   detail page) from scratch, no matter how many times the exact same
   URL had just been served — the s-maxage/stale-while-revalidate
   values in the Cache-Control headers below were pure decoration.
   Middleware rewriting to THIS file instead means the response Vercel
   actually caches is a genuine Function response, so a page N bots hit
   within its s-maxage window now costs ONE Supabase round-trip, not N.
   ============================================================ */

// shared with project.js/unit.js/blog-post.js (loaded there as a plain
// <script>) so crawler and browser JSON-LD are built by the same code
const SchemaHelpers = require('../schema-helpers.js');
const { setLangSwitch,toArabicHtml, replaceContainerContents, applyHomeContent, loadDict, oneLanguage } = require('./_i18n-server.js');
const Rich = require('./_rich.js');
const { homeForCrawlers } = require('./preload.js');

const SUPA_URL = 'https://api.aqar-factory.com';
const SUPA_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzkzNDE0OTE4LCJleHAiOjE5NTEwOTQ5MTh9.mD68-Zl0D11mxbFhuckIpEouBs3DPjjesSQjJ1ouj84';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// same "unsplash id vs. full URL" rule as data.js's window.U()
const img = (id, w = 1200) =>
  !id ? '' : /^https?:\/\//.test(id) ? id : `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;

// rich-text block `text` fields are trusted HTML (bold/italic/links from the
// block editor — see blocks-render.js) — strip tags down to plain text for
// a bot-readable body. No DOM available here, so this is a plain regex
// strip rather than project.js's detached-<div> trick.
const stripHtml = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const blocksToText = (blocks) => (Array.isArray(blocks) ? blocks : []).map(b => b && b.text ? stripHtml(b.text) : '').filter(Boolean).join(' ');

// preview bots (WhatsApp/Facebook/Twitter/…) only ever read title/description/
// image — fetching and regex-stripping the rich-text about/description
// blocks (which can be several thousand words of nested HTML) for those was
// pure wasted latency. AI-content bots still get the full row (select=*) so
// they can read the actual article/about text.
// slug_ar must be selected even in lean mode — the canonical-redirect check
// further down (HAS_SLUG_AR branch) reads row.slug_ar regardless of richMode,
// and its absence used to make every /ar/ preview-bot request (WhatsApp/
// Facebook/…) for a project/unit that HAS a distinct slug_ar silently redirect
// its own correct Arabic-slug URL onto the English slug under /ar/.
// price_value (the plain numeric price, alongside the formatted display
// string in `price`) is needed for Offer.price in the Product schema built
// below — Schema.org/Google Rich Results want a clean number, not
// "EGP 3,200,000"
const LEAN_SELECT = {
  projects: 'published_en,slug,slug_ar,seo_title,seo_title_ar,seo_description,seo_description_ar,name,name_ar,tagline,cover,developer,location,city,category,status,price,price_value,created_at,updated_at',
  units: 'published_en,slug,slug_ar,seo_title,seo_title_ar,seo_description,seo_description_ar,name,name_ar,description,description_ar,cover,type,price,price_value,beds,baths,area,location,created_at,updated_at',
  blog_posts: 'slug,seo_title,seo_title_ar,seo_description,seo_description_ar,title,title_ar,excerpt,excerpt_ar,cover,author_name'
};

// projects/units can have a custom Arabic slug (slug_ar) used on /ar/ URLs
// instead of the default slug — match either column so a shared /ar/ link
// using the Arabic slug isn't silently missed
const HAS_SLUG_AR = { projects: true, units: true, blog_posts: false };

// Returns the row, or null when the query succeeded and the item genuinely
// isn't there, or LOOKUP_FAILED when we couldn't ask at all. Those last two
// used to be indistinguishable, which is fine when both just fall through to
// the client-rendered page — but the caller now answers "not there" with a
// real 404, and a Supabase hiccup must never be allowed to 404 (and so
// deindex) a page that actually exists.
const LOOKUP_FAILED = Symbol('lookup_failed');

async function fetchRow(table, slug, rich, ar) {
  try {
    const select = rich ? '*' : LEAN_SELECT[table];
    const filter = HAS_SLUG_AR[table]
      ? `or=(slug.eq.${encodeURIComponent(slug)},slug_ar.eq.${encodeURIComponent(slug)})`
      : `slug=eq.${encodeURIComponent(slug)}`;
    const res = await fetch(
      `${SUPA_URL}/rest/v1/${table}?select=${select}&${filter}&published=eq.true${SchemaHelpers.englishFilter(table, ar)}&limit=1`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } }
    );
    if (!res.ok) return LOOKUP_FAILED;
    const rows = await res.json();
    return rows[0] || null;
  } catch (_) {
    return LOOKUP_FAILED;
  }
}

// a price written without a currency gets one ("يبدأ من 24,962,000" -> "… 24,962,000 جنيه")
function withCurrency(price, isAr) {
  const s = String(price == null ? '' : price).trim();
  if (!s || /جنيه|ج\.م|ج م|egp|دولار|usd|\$|pound|يورو|€|\bLE\b/i.test(s)) return s;
  const unit = isAr ? ' جنيه' : ' EGP';
  if (/^\d+$/.test(s)) return Number(s).toLocaleString('en-US') + unit;
  const m = s.match(/\d{1,3}(?:,\d{3})+|\d{5,}|\d+(?:\.\d+)?\s*(?:مليون|ملايين|ألف|الف|million)/i);
  return m ? s.slice(0, m.index + m[0].length) + unit + s.slice(m.index + m[0].length) : s;
}
// "9 September 2026" / "9 سبتمبر 2026"
function readableDate(value, isAr) {
  const d = new Date(value);
  return isNaN(d) ? String(value || '') : d.toLocaleDateString(isAr ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
// on /ar the stored English values (category, status, country, city, unit type…) are shown in Arabic:
// the admin's Arabic names of categories and cities first, then the site's dictionary
async function arabicWords() {
  const [dict, categories, cities] = await Promise.all([loadDict().catch(() => ({})), fetchList('categories', 'select=name,name_ar'), allCities()]);
  const names = {};
  categories.concat(cities).forEach(r => { if (r.name && r.name_ar) names[r.name] = r.name_ar; });
  return (v) => { const k = String(v == null ? '' : v).trim(); return names[k] || dict[k] || v; };
}

// the developer fact of a project / unit page: links to the developer's own
// page (/developer/<slug>) when there is one, plain text otherwise
async function developerFact(devId, devName, isAr) {
  const d = devId ? await fetchById('developers', devId, 'slug,name,name_ar') : null;
  const slug = d ? SchemaHelpers.entityUrlSlug(d) : '';
  if (!slug) return devName;
  return { text: (isAr && d.name_ar) || devName || d.name, href: `https://www.aqar-factory.com${isAr ? '/ar' : ''}/developer/${encodeURIComponent(slug)}` };
}

async function fetchById(table, id, select) {
  if (!id) return null;
  try {
    const res = await fetch(
      `${SUPA_URL}/rest/v1/${table}?select=${select}&id=eq.${encodeURIComponent(id)}&limit=1`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return rows[0] || null;
  } catch (_) {
    return null;
  }
}

// a published list (the site build reads each list once and reuses it)
async function fetchList(table, query) {
  try {
    const res = await fetch(`${SUPA_URL}/rest/v1/${table}?${query}&published=eq.true`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } });
    return res.ok ? await res.json() : [];
  } catch (_) {
    return [];
  }
}
const allCities = () => fetchList('cities', 'select=*&order=sort_order.asc');
const allProjectLinks = (ar) => fetchList('projects', 'select=id,slug,slug_ar,name,name_ar,developer,developer_id,city,city_id,cover,is_featured&order=sort_order.asc' + SchemaHelpers.englishFilter('projects', ar));

// admin.js records a project/unit/post's PREVIOUS slug here every time one
// is renamed (see its recordSlugRename()) — this is how an already-indexed
// URL keeps resolving after the admin edits it, without needing a manual
// hardcoded redirect added for every rename
async function fetchRenamedRowId(table, oldSlug) {
  try {
    const res = await fetch(
      `${SUPA_URL}/rest/v1/slug_redirects?select=row_id&table_name=eq.${table}&old_slug=eq.${encodeURIComponent(oldSlug)}&limit=1`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return rows[0] ? rows[0].row_id : null;
  } catch (_) {
    return null;
  }
}

// "more from the same developer" — mirrors renderDeveloperPicks() in
// project.js/unit.js, so richMode fetchers see the same recommendations a
// real visitor would scroll down to
async function fetchRelated(table, devId, devName, excludeSlug, ar, limit = 6) {
  if (!devId && !devName) return [];
  try {
    const filter = devId ? `developer_id=eq.${encodeURIComponent(devId)}` : `developer=eq.${encodeURIComponent(devName)}`;
    const res = await fetch(
      `${SUPA_URL}/rest/v1/${table}?select=slug,slug_ar,name,name_ar&${filter}&published=eq.true${SchemaHelpers.englishFilter(table, ar)}&limit=${limit}`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return rows.filter(r => r.slug !== excludeSlug);
  } catch (_) {
    return [];
  }
}

// units-specific version of fetchRelated: a unit frequently has no
// developer_id/developer of its own, inheriting it only via its linked
// project (see the "Part of project" fallback above) — and the SAME is true
// of sibling units, so a plain units.developer_id=eq.X filter misses them.
// Mirrors unit.js's renderDeveloperPicks(), which checks each candidate
// unit's own developer OR its linked project's developer.
async function fetchRelatedUnits(devId, devName, excludeSlug, ar, limit = 6) {
  if (!devId && !devName) return [];
  try {
    const devFilter = devId ? `developer_id=eq.${encodeURIComponent(devId)}` : `developer=eq.${encodeURIComponent(devName)}`;
    const projRes = await fetch(
      `${SUPA_URL}/rest/v1/projects?select=id&${devFilter}&published=eq.true`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } }
    );
    const projIds = projRes.ok ? (await projRes.json()).map(p => p.id) : [];

    const unitDevFilter = devId ? `developer_id.eq.${encodeURIComponent(devId)}` : `developer.eq.${encodeURIComponent(devName)}`;
    const orParts = [unitDevFilter];
    if (projIds.length) orParts.push(`project_id.in.(${projIds.join(',')})`);
    const res = await fetch(
      `${SUPA_URL}/rest/v1/units?select=slug,slug_ar,name,name_ar&or=(${orParts.join(',')})&published=eq.true${SchemaHelpers.englishFilter('units', ar)}&limit=${limit}`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return rows.filter(r => r.slug !== excludeSlug);
  } catch (_) {
    return [];
  }
}

// units directly assigned to a project via the unit's own "Linked project"
// picker in the admin — mirrors renderProjectUnits() in project.js
async function fetchUnitsForProject(projectId, ar, limit = 12) {
  try {
    const res = await fetch(
      `${SUPA_URL}/rest/v1/units?select=slug,slug_ar,name,name_ar,type,location,price&project_id=eq.${encodeURIComponent(projectId)}&published=eq.true${SchemaHelpers.englishFilter('units', ar)}&order=sort_order.asc&limit=${limit}`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } }
    );
    if (!res.ok) return [];
    return await res.json();
  } catch (_) {
    return [];
  }
}

// mirrors fetchRelated()'s query shape above — the listing pages render
// every card entirely client-side, so bots need the same real <a> links
// injected server-side. The listing pages are the only place most detail
// pages are linked from at all: a cap here (it was 60, with 100+ projects
// and units) left every item past it with zero internal links - 94 sitemap
// URLs Google could only find via the sitemap, the "Discovered - currently
// not indexed" pattern. List everything published.
async function fetchListingRows(table, extraSelect, ar, limit = 1000) {
  try {
    const res = await fetch(
      `${SUPA_URL}/rest/v1/${table}?select=${extraSelect}&published=eq.true${SchemaHelpers.englishFilter(table, ar)}&order=sort_order.asc&limit=${limit}`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } }
    );
    if (!res.ok) return [];
    return await res.json();
  } catch (_) {
    return [];
  }
}

// the content_blocks 'company' singleton row store.js's getCompany()/
// branding.js read client-side - logo for OG images, plus the address/
// phone/hours/socials the static pages' Organization markup is built from
async function fetchCompany() {
  try {
    const res = await fetch(
      `${SUPA_URL}/rest/v1/content_blocks?select=value&key=eq.company&limit=1`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } }
    );
    if (!res.ok) return {};
    const rows = await res.json();
    return (rows[0] && rows[0].value) || {};
  } catch (_) {
    return {};
  }
}

// the home page texts edited in the admin (content blocks hero / stats / cta)
async function fetchHomeContent() {
  try {
    const res = await fetch(`${SUPA_URL}/rest/v1/content_blocks?select=key,value&key=in.(hero,stats,cta)`,
      { headers: { apikey: SUPA_ANON_KEY, Authorization: `Bearer ${SUPA_ANON_KEY}` } });
    if (!res.ok) return {};
    return Object.fromEntries((await res.json()).map(r => [r.key, r.value]));
  } catch (_) {
    return {};
  }
}

// STATIC_HREFLANG_PAGES' raw HTML source hardcodes its <title>/<meta
// description> in English, translated to Arabic only by i18n.js client-side
// — which never runs for a bot reading this response. Confirmed live before
// this fix: Googlebot's crawl of /ar (the single highest-authority page on
// the whole site) and every /ar/ listing page got `lang="ar"` but an
// English <title> and description — the exact class of bug this file exists
// to eliminate, just never extended to these 6 pages. Every EN/AR pair below
// is copied verbatim from i18n.js's own translation dictionary, so it's
// guaranteed to match what a real Arabic-mode visitor is already shown.
const STATIC_META = {
  '/': {
    title: 'Aqar Factory — Real Estate Done Right', titleAr: 'Aqar Factory — العقارات كما ينبغي',
    description: "Aqar Factory — browse apartments, villas and offices for sale in New Cairo, New Capital, Sheikh Zayed and the North Coast, with developer payment plans.",
    descriptionAr: 'Aqar Factory — تصفح شقق وفيلات ومكاتب للبيع في القاهرة الجديدة والعاصمة الإدارية والشيخ زايد والساحل الشمالي، مع أنظمة تقسيط من كبرى الشركات العقارية.'
  },
  '/projects.html': {
    title: 'Projects — Aqar Factory', titleAr: 'المشاريع — Aqar Factory',
    description: 'Browse Aqar Factory developments by category and city — residential, offices, luxury villas, retail and mixed-use projects.',
    descriptionAr: 'تصفح مشاريع Aqar Factory حسب الفئة والمدينة — سكني، مكاتب، فلل فاخرة، تجزئة، ومشاريع متعددة الاستخدامات.'
  },
  '/units.html': {
    title: 'Units — Aqar Factory', titleAr: 'الوحدات — Aqar Factory',
    description: 'Browse Aqar Factory units by type and city — villas, apartments, duplexes, townhouses, studios, offices and retail spaces for sale.',
    descriptionAr: 'تصفح وحدات Aqar Factory حسب النوع والمدينة — فلل، شقق، دوبلكس، تاون هاوس، استوديوهات، مكاتب ومساحات تجزئة للبيع.'
  },
  '/cities.html': {
    title: 'Cities — Aqar Factory', titleAr: 'المدن — Aqar Factory',
    description: 'Browse real-estate projects and units by city — read about each area and see what we have for sale there.',
    descriptionAr: 'تصفح المشروعات والوحدات العقارية حسب المدينة — اقرأ عن كل منطقة وتعرف على ما نعرضه للبيع فيها.'
  },
  '/developers.html': {
    title: 'Developers — Aqar Factory', titleAr: 'المطورون — Aqar Factory',
    description: "Browse the real-estate developers we work with — see each developer's projects, prices and payment plans on Aqar Factory.",
    descriptionAr: 'تصفح شركات التطوير العقاري التي نتعامل معها — شاهد مشروعات كل مطور وأسعارها وخطط السداد على Aqar Factory.'
  },
  '/blog.html': {
    title: 'Blog — Aqar Factory', titleAr: 'المدونة — Aqar Factory',
    description: 'Market insight, buying guides and stories from the Aqar Factory team — real estate, done right.',
    descriptionAr: 'رؤى السوق وأدلة الشراء وقصص من فريق Aqar Factory — العقارات كما ينبغي.'
  },
  '/about.html': {
    title: 'About Us — Aqar Factory', titleAr: 'من نحن — Aqar Factory',
    description: "Aqar Factory is a boutique real-estate house curating homes, offices and luxury spaces. Meet the team and the philosophy behind the work.",
    descriptionAr: 'Aqar Factory بيت عقاري متخصص يختار المنازل والمكاتب والمساحات الفاخرة. تعرّف على الفريق والفلسفة وراء العمل.'
  },
  '/privacy.html': {
    title: 'Privacy Policy — Aqar Factory', titleAr: 'سياسة الخصوصية — Aqar Factory',
    description: 'How Aqar Factory collects, uses and protects your personal data, what cookies the website uses, and how to exercise your rights.',
    descriptionAr: 'كيف تجمع Aqar Factory بياناتك الشخصية وتستخدمها وتحميها، وما ملفات الارتباط التي يستخدمها الموقع، وكيف تمارس حقوقك.'
  },
  '/terms.html': {
    title: 'Terms of Use — Aqar Factory', titleAr: 'شروط الاستخدام — Aqar Factory',
    description: 'The terms that apply when you use the Aqar Factory website: listings and prices, acceptable use, intellectual property and liability.',
    descriptionAr: 'الشروط التي تسري عند استخدامك موقع Aqar Factory: العقارات والأسعار والاستخدام المقبول والملكية الفكرية والمسؤولية.'
  },
  '/contact.html': {
    title: 'Contact — Aqar Factory', titleAr: 'تواصل معنا — Aqar Factory',
    description: 'Get in touch with Aqar Factory. Book a viewing, ask about a listing, or talk to an advisor — our team replies within one business day.',
    descriptionAr: 'تواصل مع Aqar Factory. احجز معاينة، اسأل عن عقار، أو تحدث مع مستشار — يرد فريقنا خلال يوم عمل واحد.'
  }
};

// one entry per listing page: which table backs it, the id of the (empty,
// client-filled) container div in the static HTML to inject real <a> links
// into, and how to turn one DB row into a {slug, name, sub} triple for the
// current language — sub is just a one-line bit of real substance (price/
// location/excerpt) so this doesn't read as a bare, spammy link list
const detailHref = (kindPath) => (slug, ar) => `${ar ? '/ar' : ''}/${kindPath}/${encodeURIComponent(String(slug).replace(/^\/+|\/+$/g, ''))}`;
const LISTING_INJECT = {
  '/projects.html': [{
    table: 'projects', containerId: 'projectsGrid',
    select: 'slug,slug_ar,name,name_ar,tagline,location',
    href: detailHref('project'),
    row: (r, ar) => ({
      slug: (ar && r.slug_ar) || r.slug,
      name: (ar && r.name_ar) || r.name,
      sub: r.tagline || r.location || ''
    })
  }],
  '/units.html': [{
    table: 'units', containerId: 'unitsGrid',
    select: 'slug,slug_ar,name,name_ar,location,price',
    href: detailHref('unit'),
    row: (r, ar) => ({
      slug: (ar && r.slug_ar) || r.slug,
      name: (ar && r.name_ar) || r.name,
      sub: [r.location, r.price].filter(Boolean).join(' — ')
    })
  }],
  '/cities.html': [{
    table: 'cities', containerId: 'cityRows', limit: 100,
    select: 'slug,name,name_ar,country,description,description_ar',
    href: (slug, ar) => `${ar ? '/ar' : ''}/city/${encodeURIComponent(slug)}`,
    row: (r, ar) => ({ slug: SchemaHelpers.entityUrlSlug(r), name: (ar && r.name_ar) || r.name, sub: ((ar ? r.description_ar : r.description) || '').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1') || r.country || '' })
  }],
  '/developers.html': [{
    // every published developer; one without projects links to a short noindex page
    table: 'developers', containerId: 'devRows', limit: 200,
    select: 'slug,name,name_ar,description,description_ar,projects(count)',
    href: (slug, ar) => `${ar ? '/ar' : ''}/developer/${encodeURIComponent(slug)}`,
    row: (r, ar) => ({
      slug: SchemaHelpers.entityUrlSlug(r),
      name: (ar && r.name_ar) || r.name,
      sub: ((ar ? r.description_ar : r.description) || '').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, 160)
    })
  }],
  '/blog.html': [{
    table: 'blog_posts', containerId: 'blogGrid',
    select: 'slug,title,title_ar,excerpt,excerpt_ar',
    href: detailHref('blog'),
    // blog_posts has no slug_ar (HAS_SLUG_AR.blog_posts is false elsewhere
    // in this file too) — the AR page reuses the same EN slug
    row: (r, ar) => ({
      slug: r.slug,
      name: (ar && r.title_ar) || r.title,
      sub: (ar ? r.excerpt_ar : r.excerpt) || r.excerpt || ''
    })
  }],
  '/': [
    {
      table: 'projects', containerId: 'projectList', limit: 4,
      select: 'slug,slug_ar,name,name_ar,tagline,location',
      href: detailHref('project'),
      row: (r, ar) => ({
        slug: (ar && r.slug_ar) || r.slug,
        name: (ar && r.name_ar) || r.name,
        sub: r.tagline || r.location || ''
      })
    },
    {
      // links to the filtered listing, not a detail page — same URL
      // scheme as the real <a href> fix shipped for these cards
      // (script.js's renderCities())
      table: 'cities', containerId: 'cityGrid', limit: 20,
      select: 'slug,name,name_ar,country',
      href: (slug, ar) => `${ar ? '/ar' : ''}/city/${encodeURIComponent(slug)}`,
      row: (r, ar) => ({ slug: SchemaHelpers.entityUrlSlug(r), name: (ar && r.name_ar) || r.name, sub: r.country || '' })
    }
  ]
};

// site-wide navigation for the crawler version of a detail page. This page
// used to have no links back into the site at all (only "related" items),
// so a crawler landing on it had nowhere to go - and to Google it looked
// nothing like the page visitors get, which has a full header and footer.
const NAV = {
  en: { home: 'Home', projects: 'Projects', units: 'Units', cities: 'Cities', developers: 'Developers', blog: 'Blog', about: 'About Us', contact: 'Contact', other: 'العربية' },
  ar: { home: 'الرئيسية', projects: 'مشاريع', units: 'الوحدات', cities: 'المدن', developers: 'المطورون', blog: 'المدونة', about: 'من نحن', contact: 'تواصل معنا', other: 'English' }
};
function siteNav(isAr) {
  const L = NAV[isAr ? 'ar' : 'en'];
  const pre = isAr ? '/ar' : '';
  const S = 'https://www.aqar-factory.com';
  return [
    [L.home, isAr ? S + '/ar' : S + '/'], [L.projects, S + pre + '/projects.html'], [L.units, S + pre + '/units.html'], [L.cities, S + pre + '/cities.html'], [L.developers, S + pre + '/developers.html'],
    [L.blog, S + pre + '/blog.html'], [L.about, S + pre + '/about.html'], [L.contact, S + pre + '/contact.html']
  ].map(([label, href]) => `<a href="${esc(href)}">${esc(label)}</a>`).join(' | ');
}

// the page's own rich content with its structure kept: headings, lists, tables,
// links and bold stay what they are (see _rich.js - nothing else gets through)
function blocksToSafeHtml(blocks, altText, word, figure) {
  return Rich.blocksToHtml(blocks, { altText, word: word || 'image', imageUrl: (u) => img(u, 800), figure });
}

// the crawler version has no site stylesheet: just enough for a phone screen
const BOT_CSS = 'body{margin:0 auto;max-width:860px;padding:16px;font:17px/1.7 -apple-system,"Segoe UI",Roboto,Tahoma,Arial,sans-serif;color:#17212b;background:#fff;overflow-wrap:break-word}' +
  'img{max-width:100%;height:auto;display:block;margin:12px 0}h1{font-size:1.6rem;line-height:1.35}h2{font-size:1.3rem;line-height:1.4;margin:1.6em 0 .5em}h3{font-size:1.12rem}' +
  'table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse}td,th{border:1px solid #d9dee3;padding:6px 10px;text-align:start;vertical-align:top}' +
  'a{color:#b3123b}nav{font-size:.95rem;line-height:2}ul,ol{padding-inline-start:1.4em}';

function pageHTML({ noindex, singleLanguage, title, description, image, url, canonicalUrl, hreflangEn, hreflangAr, type, facts, bodyText, bodyBlocks, amenities, gallery, consultants, brochurePdf, related, projectUnits, faqPairs, parentProject, crumb, relatedArticles, relatedProjects, isAr, jsonLd }) {
  const linkList = (heading, list) => ((list && list.length) ? `<h2>${heading}</h2><ul>${list.map(r => `<li><a href="${esc(r.url)}">${esc(r.name)}</a></li>`).join('')}</ul>` : '');
  const articleLinks = linkList(isAr ? 'مقالات ذات صلة' : 'Related articles', relatedArticles) + linkList(isAr ? 'مشاريع ذات صلة' : 'Related projects', relatedProjects);
  const factsList = facts.length
    ? `<h2>${isAr ? 'معلومات أساسية' : 'Key facts'}</h2><ul>${facts.map(([k, v]) => `<li><b>${esc(k)}:</b> ${v && v.href ? `<a href="${esc(v.href)}">${esc(v.text)}</a>` : esc(v)}</li>`).join('')}</ul>` : '';
  const amenitiesList = (amenities && amenities.length)
    ? `<h2>${isAr ? 'المرافق والخدمات' : 'Amenities'}</h2><ul>${amenities.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : '';
  const consultantsList = (consultants && consultants.length)
    ? `<h2>${isAr ? 'الاستشاريون' : 'Consultants'}</h2><ul>${consultants.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : '';
  const brochureLink = brochurePdf ? `<p><a href="${esc(brochurePdf)}">${isAr ? 'الكتيّب (PDF)' : 'Brochure (PDF)'}</a></p>` : '';
  const galleryHtml = (gallery && gallery.length)
    ? `<h2>${isAr ? `معرض الصور (${gallery.length})` : `Gallery (${gallery.length} photos)`}</h2>` + gallery.map((g, i) => `<img data-dim src="${esc(g)}" alt="${esc(title)} – ${isAr ? 'صورة' : 'photo'} ${i + 1}">`).join('')
    : '';
  const projectUnitsHtml = (projectUnits && projectUnits.length)
    ? `<h2>${isAr ? 'وحدات المشروع' : 'Units in this project'}</h2><ul>${projectUnits.map(r => `<li><a href="${esc(r.url)}">${esc(r.name)}</a></li>`).join('')}</ul>`
    : '';
  const faqHtml = (faqPairs && faqPairs.length)
    ? `<section><h2>${isAr ? 'الأسئلة الشائعة' : 'Frequently Asked Questions'}</h2>${SchemaHelpers.faqItemsHtml(faqPairs)}</section>`
    : '';
  const relatedHtml = (related && related.length)
    ? `<h2>${isAr ? 'من نفس المطوّر' : 'Related, from the same developer'}</h2><ul>${related.map(r => `<li><a href="${esc(r.url)}">${esc(r.name)}</a></li>`).join('')}</ul>`
    : '';
  const parentHtml = parentProject
    ? `<p>${isAr ? 'جزء من مشروع' : 'Part of project'}: <a href="${esc(parentProject.url)}">${esc(parentProject.name)}</a></p>`
    : '';
  const crumbHtml = crumb
    ? `<nav aria-label="breadcrumb">${crumb.map(c => `<a href="${esc(c.item)}">${esc(c.name)}</a>`).join(' / ')}</nav>`
    : '';
  const contentHtml = blocksToSafeHtml(bodyBlocks, title, isAr ? 'صورة' : 'image');
  const otherLangUrl = isAr ? hreflangEn : hreflangAr;
  return `<!DOCTYPE html>
<html lang="${isAr ? 'ar' : 'en'}" dir="${isAr ? 'rtl' : 'ltr'}"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<style>${BOT_CSS}</style>
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" href="/icon-96.png" sizes="96x96">
<link rel="icon" type="image/png" href="/icon-192.png" sizes="192x192">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="canonical" href="${esc(canonicalUrl)}">
${singleLanguage ? '' : `<link rel="alternate" hreflang="en" href="${esc(hreflangEn)}">
<link rel="alternate" hreflang="ar" href="${esc(hreflangAr)}">
<link rel="alternate" hreflang="x-default" href="${esc(hreflangEn)}">`}${noindex ? '<meta name="robots" content="noindex,follow">' : ''}
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Aqar Factory">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
${image ? `<meta property="og:image" content="${esc(image)}">` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
${image ? `<meta name="twitter:image" content="${esc(image)}">` : ''}
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
</head><body>
<header><nav>${siteNav(isAr)} | <a href="${esc(otherLangUrl)}" hreflang="${isAr ? 'en' : 'ar'}">${esc(NAV[isAr ? 'ar' : 'en'].other)}</a></nav></header>
<main>
${crumbHtml}
<h1>${esc(title)}</h1>
${image ? `<img data-dim src="${esc(image)}" alt="${esc(title)}">` : ''}
${parentHtml}
${contentHtml || `<p>${esc(bodyText)}</p>`}
${factsList}
${amenitiesList}
${brochureLink}
${consultantsList}
${faqHtml}
${galleryHtml}
${projectUnitsHtml}
${relatedHtml}
${articleLinks}
</main>
<footer><nav>${siteNav(isAr)}</nav></footer>
</body></html>`;
}

function sendHtml(res, status, html, cacheControl) {
  res.status(status);
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (cacheControl) res.setHeader('cache-control', cacheControl);
  res.send(html);
}

function redirect301(res, location) {
  // a rewrite doesn't change the visible URL, but the FUNCTION we were
  // rewritten to can still answer with a real redirect — it reaches the
  // client exactly as if middleware had issued it directly. A short cache
  // is safe here (matches the previous inline behaviour) and cuts repeat
  // Supabase lookups for a URL a crawler keeps re-testing.
  res.status(301);
  res.setHeader('location', location);
  res.setHeader('cache-control', 'public, max-age=0, s-maxage=60');
  res.end();
}

async function handleStatic(req, res, params) {
  const page = params.get('page') || '/';
  const isAr = params.get('lang') === 'ar';
  const arPath = page === '/' ? '/ar' : '/ar' + page;
  const enUrl = `https://www.aqar-factory.com${page}`;
  const arUrl = `https://www.aqar-factory.com${arPath}`;

  try {
    // 'x-mw-static-fetch' tells middleware.js not to rewrite THIS request
    // back to this very function — without it, this self-fetch (missing
    // Sec-Fetch-Mode, since it's a server-to-server fetch) would look
    // bot-like to middleware and recurse.
    const staticRes = await fetch(`https://www.aqar-factory.com${page}`, { headers: { 'x-mw-static-fetch': '1' } });
    if (!staticRes.ok) {
      return sendHtml(res, staticRes.status, await staticRes.text().catch(() => ''), null);
    }
    let html = await staticRes.text();
    // every static page's source hardcodes <html lang="en">, corrected to
    // the real language only by i18n.js client-side — which never runs for
    // a bot reading this raw response
    if (isAr) html = html.replace('<html lang="en">', '<html lang="ar" dir="rtl">');
    html = setLangSwitch(html, isAr, enUrl, arUrl);
    // the raw static pages are written in English and only translated in the
    // browser by i18n.js, which a crawler never runs: translate them here, the
    // same way api/preload.js does for visitors
    if (isAr) { try { html = await toArabicHtml(html); } catch (_) { /* keep the English source */ } }

    const meta = STATIC_META[page] || null;
    const title = meta ? (isAr ? meta.titleAr : meta.title) : '';
    const description = meta ? (isAr ? meta.descriptionAr : meta.description) : '';
    if (meta) {
      // the raw source's <title>/<meta description> are hardcoded English —
      // i18n.js only ever corrects them client-side, which a bot never runs.
      // Confirmed live before this fix: Googlebot's crawl of /ar (the single
      // highest-authority page on the whole site) and every /ar/ listing
      // page got lang="ar" but an English title and description.
      html = html.replace(/<title[^>]*>[^<]*<\/title>/, `<title data-i18n>${esc(title)}</title>`);
      html = html.replace(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${esc(description)}"`);
    }

    const [injectResults, company] = await Promise.all([
      Promise.all((LISTING_INJECT[page] || []).map(async cfg => {
        const [rows, dict] = await Promise.all([fetchListingRows(cfg.table, cfg.select, isAr, cfg.limit), isAr ? loadDict().catch(() => ({})) : {}]);
        // on /ar: a city without an Arabic name uses the site dictionary, and an English-only
        // line of description is left out
        // (and a text typed with both languages shows the page's one)
        const items = rows.map(r => cfg.row(r, isAr)).filter(x => x.slug && x.name)
          .map(x => ({ slug: x.slug, name: oneLanguage(x.name, isAr), sub: oneLanguage(x.sub, isAr) })).map(x => !isAr ? x : ({
          slug: x.slug, name: dict[x.name] || x.name,
          sub: dict[x.sub] || (/[؀-ۿ]/.test(x.sub || '') ? x.sub : '')
        }));
        const listHtml = `<ul>${items.map(x =>
          `<li><a href="${esc(cfg.href(x.slug, isAr))}">${esc(x.name)}</a>${x.sub ? ' — ' + esc(x.sub) : ''}</li>`
        ).join('')}</ul>`;
        return { containerId: cfg.containerId, listHtml };
      })),
      fetchCompany()
    ]);
    for (const { containerId, listHtml } of injectResults) {
      html = replaceContainerContents(html, containerId, listHtml);
    }
    // the home page's admin-edited texts, as visitors see them
    if (page === '/') {
      const content = await fetchHomeContent();
      html = applyHomeContent(html, content, isAr);
      try { html = await homeForCrawlers(html, content, isAr); } catch (_) { /* keep the plain lists and photo */ }
    }

    // self-canonical, stripped of any query string (city/cat filters on
    // projects.html/units.html are 100% client-side — this bot-served
    // response is byte-identical no matter what's in the query string)
    const pageUrl = isAr ? arUrl : enUrl;
    // list and text pages have no picture of their own: the site's share picture (made by cf/build.js)
    const image = 'https://www.aqar-factory.com/og-default.jpg';
    // Full business entity (Organization + RealEstateAgent: address, phone,
    // hours, socials - all shown on the contact page) plus WebSite on every
    // static page, and a page-type node for the pages that have one. The
    // static source files carry a copy of this block (id="siteSchema") for
    // real browsers/validators; it's dropped here so bots get exactly one,
    // built fresh from the database.
    html = html.replace(/<script type="application\/ld\+json" id="siteSchema">[\s\S]*?<\/script>\s*/, '');
    const PAGE_TYPE = {
      '/about.html': 'AboutPage', '/contact.html': 'ContactPage', '/privacy.html': 'WebPage', '/terms.html': 'WebPage',
      '/projects.html': 'CollectionPage', '/units.html': 'CollectionPage', '/cities.html': 'CollectionPage', '/developers.html': 'CollectionPage', '/blog.html': 'CollectionPage'
    };
    const graph = [SchemaHelpers.companyNode(company), SchemaHelpers.websiteNode()];
    if (PAGE_TYPE[page]) {
      graph.push({
        '@type': PAGE_TYPE[page], '@id': pageUrl + '#webpage', url: pageUrl,
        name: title || undefined, description: description || undefined,
        inLanguage: isAr ? 'ar' : 'en',
        isPartOf: { '@id': SchemaHelpers.WEBSITE_ID }, about: { '@id': SchemaHelpers.ORG_ID }
      });
    }
    const jsonLd = `<script type="application/ld+json" id="siteSchema">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph })}</script>\n`;
    const tags = `<link rel="canonical" href="${esc(pageUrl)}">\n` +
      `<link rel="alternate" hreflang="en" href="${esc(enUrl)}">\n<link rel="alternate" hreflang="ar" href="${esc(arUrl)}">\n<link rel="alternate" hreflang="x-default" href="${esc(enUrl)}">\n` +
      (title ? `<meta property="og:type" content="website">\n<meta property="og:site_name" content="Aqar Factory">\n<meta property="og:title" content="${esc(title)}">\n<meta property="og:description" content="${esc(description)}">\n<meta property="og:url" content="${esc(pageUrl)}">\n` : '') +
      (image ? `<meta property="og:image" content="${esc(image)}">\n` : '') +
      (title ? `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">\n<meta name="twitter:title" content="${esc(title)}">\n<meta name="twitter:description" content="${esc(description)}">\n` : '') +
      (image ? `<meta name="twitter:image" content="${esc(image)}">\n` : '') +
      jsonLd + '</head>';
    sendHtml(res, 200, html.replace('</head>', tags), 'public, max-age=0, s-maxage=3600, stale-while-revalidate=604800');
  } catch (_) {
    // best-effort: never answer a bot with a hard error over a caching
    // refactor — fetch and hand back the plain static file unmodified
    try {
      const fallback = await fetch(`https://www.aqar-factory.com${page}`, { headers: { 'x-mw-static-fetch': '1' } });
      sendHtml(res, 200, await fallback.text(), null);
    } catch (__) {
      sendHtml(res, 502, '<!DOCTYPE html><title>Aqar Factory</title>', null);
    }
  }
}

/* ---------- the visitor page's own parts, written into its first HTML ----------
   project.js / unit.js / blog-post.js draw these again from the database. Written
   here the same way, nothing below them moves when they do. Keep the two in step. */
const PIN_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11Z" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="10" r="2.5" stroke="currentColor" stroke-width="1.6"/></svg>';
const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ARROW_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M7 17 17 7M9 7h8v8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// window.formatPrice (card-contact.js)
const shownPrice = (v) => { const s = String(v == null ? '' : v).trim(); return /^\d+$/.test(s) ? 'EGP ' + Number(s).toLocaleString('en-US') : s; };
const sitePath = (u) => String(u || '').replace(/^https?:\/\/[^/]+/, '');

function fillVisitorParts(page, { table, row, isAr, tr, city, developer, parentProject, ownUnits }) {
  const put = (needle, replacement) => { page = page.replace(needle, () => replacement); };
  const local = (en, ar) => (isAr && row[ar]) ? row[ar] : row[en];
  const here = (v) => oneLanguage(v, isAr);

  if (table === 'blog_posts') {
    const tags = (isAr && Array.isArray(row.tags_ar) && row.tags_ar.length) ? row.tags_ar : row.tags;
    const date = new Date(row.published_at || row.created_at || '');
    put('<b id="crumbTitle">Article</b>', `<b id="crumbTitle">${esc(local('title', 'title_ar') || '')}</b>`);
    put('<div class="blog-post-tags" id="postTags"></div>', `<div class="blog-post-tags" id="postTags">${(Array.isArray(tags) ? tags : []).map(t => `<span class="blog-tag">${esc(t)}</span>`).join('')}</div>`);
    put('<b id="authorName"></b>', `<b id="authorName">${esc(row.author_name || '')}</b>`);
    put('<span class="blog-post-date" id="postDate"></span>', `<span class="blog-post-date" id="postDate">${isNaN(date) ? '' : esc(date.toLocaleDateString(isAr ? 'ar' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' }))}</span>`);
    return page;
  }

  const unitPage = table === 'units';
  const badge = (text, dark) => `<span class="dbadge${dark ? ' dark' : ''}">${esc(text || '')}</span>`;
  put('<div class="detail-badges" id="badges"></div>', `<div class="detail-badges" id="badges">${unitPage
    ? badge(row.type ? tr(row.type) : '', true) + (row.badge ? badge(tr(row.badge)) : '')
    : badge(row.category ? tr(row.category) : '', true) + badge(row.status ? tr(row.status) : '') + badge(row.year)}</div>`);
  const locId = unitPage ? 'unitLoc' : 'projLoc';
  if (row.location) page = page.replace(new RegExp(`<p class="d-loc" id="${locId}">[^<]*</p>`), () => `<p class="d-loc" id="${locId}">${PIN_SVG}${esc(here(row.location))}</p>`);
  if (row.price) page = page.replace(/<div class="price" id="price" hidden>(?:<small>[^<]*<\/small>)?<\/div>/, () => `<div class="price" id="price"><small>${esc(tr(unitPage ? 'Price' : 'Starting from'))}</small>${esc(shownPrice(row.price))}</div>`);

  const cityValue = city ? `<a class="dev-link" href="${esc(sitePath(city.href))}">${esc(city.name)}</a>` : '';
  const facts = (unitPage
    ? [['Type', row.type ? esc(tr(row.type)) : ''], ['Bedrooms', esc(row.beds || '')], ['Bathrooms', esc(row.baths || '')], ['Area', esc(row.area || '')], ['Location', esc(here(row.location) || '')]]
    : [['Status', row.status ? esc(tr(row.status)) : ''], ['Handover', esc(row.handover || '')], ['Units', esc(row.units || '')], ['Floors', esc(row.floors || '')], ['Unit size', esc(row.area || '')], ['City', cityValue || esc(row.city || '')], ['Location', esc(here(row.location) || '')]])
    .filter(([, v]) => v).map(([k, v]) => `<div><dt>${esc(tr(k))}</dt><dd>${v}</dd></div>`).join('')
    + (unitPage && cityValue ? `<div id="factCity"><dt>${esc(tr('City'))}</dt><dd>${cityValue}</dd></div>` : '');
  put('<dl class="fact-list" id="factList"></dl>', `<dl class="fact-list" id="factList">${facts}</dl>`);

  if (unitPage) {
    if (parentProject) {
      put('<a href="#" class="project-link-banner" id="projectBanner" hidden>', `<a href="${esc(sitePath(parentProject.url))}" class="project-link-banner" id="projectBanner">`);
      put('<span class="plb-name" id="projectBannerName"></span>', `<span class="plb-name" id="projectBannerName">${esc(parentProject.name)}</span>`);
    }
    return page;
  }

  put('<div class="amenity-grid" id="amenities"></div>', `<div class="amenity-grid" id="amenities">${(row.amenities || []).map(a => `<div class="amenity"><span class="ic">${CHECK_SVG}</span>${esc(a)}</div>`).join('')}</div>`);
  if (developer) {
    put('<b id="devName">—</b>', `<b id="devName">${developer.href ? `<a href="${esc(sitePath(developer.href))}">${esc(developer.text)}</a>` : esc(developer)}</b>`);
  }
  if (row.brochure_pdf) page = page.replace(/(<a href=")#("[^>]*id="brochureBtn") hidden/, (m, a, b) => a + esc(row.brochure_pdf) + b);
  // "units in this project" sits above the facts: its first card, so it does not push them down later
  if (ownUnits.length) {
    const u = ownUnits[0];
    const name = (isAr && u.name_ar) || u.name;
    const href = `${isAr ? '/ar' : ''}/unit/${encodeURIComponent(String((isAr && u.slug_ar) || u.slug).replace(/^\/+|\/+$/g, ''))}`;
    const card = `<a class="pcard" href="${esc(href)}"><div class="pcard-img" data-gallery><div class="pg-shade"></div><span class="pcard-cat">${esc(u.type ? tr(u.type) : '')}</span></div>` +
      `<div class="pcard-body"><h3>${esc(name)}</h3><p class="pcard-loc">${PIN_SVG}${esc(here(u.location) || '')}</p><div class="pcard-foot"><span class="pcard-price">${esc(shownPrice(u.price))}</span><span class="arrow">${ARROW_SVG}</span></div></div></a>`;
    put('<div class="unit-carousel-aside" id="projectUnitsSection" hidden>', '<div class="unit-carousel-aside" id="projectUnitsSection">');
    put('<div class="unit-carousel-track" id="projectUnits"></div>', `<div class="unit-carousel-track in" id="projectUnits">${card}</div>`);
    if (ownUnits.length > 1) {
      put('<div class="testi-nav" id="projectUnitsNav" hidden>', '<div class="testi-nav" id="projectUnitsNav">');
      put('<span id="projectUnitsPages">01</span>', `<span id="projectUnitsPages">${String(ownUnits.length).padStart(2, '0')}</span>`);
    }
  }
  return page;
}

// the page template real visitors get (project.html / unit.html /
// blog-post.html), fetched with the internal header middleware lets
// straight through
async function fetchTemplate(kindPath) {
  const file = kindPath === 'blog' ? 'blog-post' : kindPath;
  try {
    const r = await fetch(`https://www.aqar-factory.com/${file}.html`, { headers: { 'x-mw-static-fetch': '1' }, redirect: 'manual' });
    if (!r.ok) return null;
    const html = await r.text();
    // never inject into the wrong page (e.g. a redirect to a listing page)
    return html.includes(`src="${file}.js"`) ? html : null;
  } catch (_) {
    return null;
  }
}

async function handleDetail(req, res, params) {
  const kindPath = params.get('kind'); // 'project' | 'unit' | 'blog'
  const slugFromUrl = params.get('slug') || '';
  const isAr = params.get('lang') === 'ar';
  // shell mode = a real browser: the normal visitor page, but with this
  // page's title/description/canonical/hreflang/JSON-LD already in <head>,
  // so anything reading the raw HTML (validators, link previews, crawlers
  // that don't identify themselves) sees them without running JavaScript
  const shell = params.get('shell') === '1';
  const richMode = shell || params.get('rich') === '1';

  const table = kindPath === 'unit' ? 'units' : kindPath === 'blog' ? 'blog_posts' : 'projects';

  const row = await fetchRow(table, slugFromUrl, richMode, isAr);
  // couldn't reach Supabase — this function only exists to build cacheable
  // bot content, so on a genuine outage the safest answer is a short-lived
  // 404 rather than guessing; Google retries a 5xx-adjacent state on its
  // own schedule without deindexing, same intent as the original design
  if (row === LOOKUP_FAILED) {
    if (shell) {
      // a visitor still gets the working page; it loads its own data
      const tpl = await fetchTemplate(kindPath);
      if (tpl) return sendHtml(res, 200, tpl, 'public, max-age=0, s-maxage=10');
    }
    return sendHtml(res, 503, '<!DOCTYPE html><title>Aqar Factory</title><p>Temporarily unavailable.</p>', 'public, max-age=0, s-maxage=10');
  }
  if (!row) {
    // Before giving up: an Arabic slug typed with spaces used to be stored
    // verbatim, so the same page can be addressed as "…داون تاون" (spaces,
    // which only ever works percent-encoded) or "…داون-تاون" (dashes, the form
    // everyone actually expects and links to). Try the other form and 301 onto
    // whichever one really exists, so a slug being tidied up in the admin can
    // never strand the URL Google already indexed — in either direction.
    const alt = /\s/.test(slugFromUrl) ? slugFromUrl.replace(/\s+/g, '-')
              : slugFromUrl.includes('-') ? slugFromUrl.replace(/-+/g, ' ')
              : null;
    if (alt) {
      const altRow = await fetchRow(table, alt, false, isAr);
      if (altRow && altRow !== LOOKUP_FAILED) {
        return redirect301(res, `${isAr ? '/ar' : ''}/${kindPath}/${encodeURIComponent(alt)}`);
      }
    }
    // The row this slug used to point at may have been renamed since Google
    // indexed it — look up its stable id and redirect to whatever slug it
    // answers to NOW, so a project renamed twice still resolves through
    // both of its old URLs, not just the first one anyone happened to fix.
    const renamedRowId = await fetchRenamedRowId(table, slugFromUrl);
    if (renamedRowId) {
      const currentRow = await fetchById(table, renamedRowId, 'slug,slug_ar');
      const newSlug = currentRow && ((isAr && currentRow.slug_ar) ? currentRow.slug_ar : currentRow.slug);
      if (newSlug) {
        return redirect301(res, `${isAr ? '/ar' : ''}/${kindPath}/${encodeURIComponent(newSlug)}`);
      }
    }

    // No such published row. Falling through to the CSR template here would
    // answer a crawler with HTTP 200 and an empty generic page — a soft 404,
    // which Google keeps in its index and reports as an error rather than
    // dropping cleanly. Answer with a real 404 instead (a visitor still gets
    // the site's own page, which shows its "not found" state).
    if (shell) {
      const tpl = await fetchTemplate(kindPath);
      if (tpl) return sendHtml(res, 404, tpl.replace('</head>', '<meta name="robots" content="noindex">\n</head>'), 'public, max-age=0, s-maxage=60');
    }
    return sendHtml(res, 404,
      `<!DOCTYPE html><html lang="${isAr ? 'ar' : 'en'}" dir="${isAr ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>Not found — Aqar Factory</title>` +
      `<meta name="robots" content="noindex"></head><body><h1>Not found</h1>` +
      `<p>This page is no longer available. <a href="https://www.aqar-factory.com${isAr ? '/ar' : ''}/">Go to Aqar Factory</a></p>` +
      `</body></html>`,
      'public, max-age=0, s-maxage=60');
  }

  // fetchRow() matches slug OR slug_ar on purpose — a project with NO custom
  // Arabic slug must still resolve under /ar/ via its one shared slug. But
  // that same OR-match means a project that DOES have a distinct slug_ar was
  // ALSO reachable via its English slug under /ar/, and via its Arabic slug
  // under the plain English path — two accidental duplicates of the correct
  // page, each self-declaring its own (wrong) canonical. Redirect either
  // accidental combination onto whichever URL is actually correct for the
  // requested language before anything else gets built.
  if (HAS_SLUG_AR[table]) {
    const properSlug = String((isAr && row.slug_ar) ? row.slug_ar : row.slug).replace(/^\/+|\/+$/g, '');
    if (properSlug && properSlug !== slugFromUrl) {
      return redirect301(res, `${isAr ? '/ar' : ''}/${kindPath}/${encodeURIComponent(properSlug)}`);
    }
  }

  const pick = (en, ar) => (isAr && row[ar]) ? row[ar] : row[en];
  const tr = isAr && richMode ? await arabicWords() : (v) => v;
  // pick() treats an empty [] as "filled", but the page itself falls back to
  // the English blocks when the Arabic ones are empty - content blocks have
  // to follow the page, not pick()
  const pickBlocks = (en, ar) => (isAr && Array.isArray(row[ar]) && row[ar].length) ? row[ar] : row[en];
  const linkUrl = (slug, slugAr, otherTable) => {
    const p = otherTable === 'units' ? '/unit/' : otherTable === 'blog_posts' ? '/blog/' : '/project/';
    // strip a stray leading/trailing slash defensively — see store.js's
    // buildUrl() for the full explanation (a bad stored slug otherwise
    // produces a double-slash URL that 404s for everyone)
    const s = String((isAr && slugAr) ? slugAr : slug).replace(/^\/+|\/+$/g, '');
    return `https://www.aqar-factory.com${isAr ? '/ar' : ''}${p}${encodeURIComponent(s)}`;
  };

  let title, description, image, facts = [], bodyText = '';
  let amenities = [], gallery = [], consultants = [], brochurePdf = '', related = [], projectUnits = [], parentProject = null, parentRow = null;
  let relatedArticles = [], relatedProjects = [], city = null, ownUnitRows = [];
  if (table === 'blog_posts') {
    title = pick('seo_title', 'seo_title_ar') || pick('title', 'title_ar');
    description = pick('seo_description', 'seo_description_ar') || pick('excerpt', 'excerpt_ar');
    image = img(row.cover, 1200);
    if (row.author_name) facts.push([isAr ? 'الكاتب' : 'Author', row.author_name]);
    if (row.published_at) facts.push([isAr ? 'تاريخ النشر' : 'Published', readableDate(row.published_at, isAr)]);
    const tags = pick('tags', 'tags_ar') || row.tags;
    if (tags && tags.length) facts.push([isAr ? 'الوسوم' : 'Tags', tags.join(', ')]);
    bodyText = richMode ? description + ' ' + blocksToText(pick('blocks', 'blocks_ar')) : description;
    // the article leads on: more articles and the projects it is about
    if (richMode) {
      const [posts, projects, cities, developers] = await Promise.all([
        fetchList('blog_posts', 'select=*'), allProjectLinks(isAr), allCities(), fetchList('developers', 'select=id,name,name_ar')
      ]);
      const found = SchemaHelpers.relatedForPost(row, posts, projects, cities, developers);
      relatedArticles = found.posts.map(p => ({ name: (isAr && p.title_ar) || p.title, url: linkUrl(p.slug, null, 'blog_posts'), cover: p.cover }));
      relatedProjects = found.projects.map(p => ({ name: (isAr && p.name_ar) || p.name, url: linkUrl(p.slug, p.slug_ar, 'projects'), cover: p.cover }));
    }
  } else if (table === 'projects') {
    const name = pick('name', 'name_ar') || row.name;
    const customTitle = pick('seo_title', 'seo_title_ar');
    title = customTitle || `${name} — Aqar Factory`;
    // about_blocks/about_blocks_ar is checked before tagline: tagline has no
    // _ar counterpart, so whichever language it was written in leaks onto
    // the other language's page whenever seo_description is empty - a
    // language-matched about_blocks excerpt is always the safer fallback.
    description = pick('seo_description', 'seo_description_ar')
      || (richMode ? blocksToText(pick('about_blocks', 'about_blocks_ar')) || (row.about && row.about[0]) : '')
      || row.tagline || '';
    image = img(row.cover, 1200);
    if (row.developer) facts.push([isAr ? 'المطوّر' : 'Developer', richMode ? await developerFact(row.developer_id, row.developer, isAr) : row.developer]);
    if (row.location) facts.push([isAr ? 'الموقع' : 'Location', tr(oneLanguage(row.location, isAr))]);
    if (row.city) facts.push([isAr ? 'المدينة' : 'City', tr(row.city)]);
    if (row.country) facts.push([isAr ? 'الدولة' : 'Country', tr(row.country)]);
    if (row.category) facts.push([isAr ? 'الفئة' : 'Category', tr(row.category)]);
    if (row.status) facts.push([isAr ? 'الحالة' : 'Status', tr(row.status)]);
    if (row.year) facts.push([isAr ? 'السنة' : 'Year', row.year]);
    if (row.price) facts.push([isAr ? 'السعر' : 'Price', withCurrency(row.price, isAr)]);
    if (row.units) facts.push([isAr ? 'عدد الوحدات' : 'Units', row.units]);
    if (row.floors) facts.push([isAr ? 'الطوابق' : 'Floors', row.floors]);
    if (row.area) facts.push([isAr ? 'مساحة الوحدة' : 'Unit size', row.area]);
    if (row.handover) facts.push([isAr ? 'التسليم' : 'Handover', tr(row.handover)]);
    if (row.is_rental) facts.push([isAr ? 'إيجار' : 'Rental', isAr ? 'نعم' : 'Yes']);
    if (Array.isArray(row.unit_types) && row.unit_types.length) facts.push([isAr ? 'أنواع الوحدات' : 'Unit types', row.unit_types.map(tr).join(isAr ? '، ' : ', ')]);
    bodyText = richMode ? (description + ' ' + blocksToText(pick('about_blocks', 'about_blocks_ar'))).trim() : description;
    if (richMode) {
      amenities = (row.amenities || []).map(tr);
      gallery = (row.gallery || []).map(g => img(g, 800));
      consultants = (Array.isArray(row.consultants) ? row.consultants : []).map(c => c && c.name).filter(Boolean);
      brochurePdf = row.brochure_pdf || '';
      const [relProjects, relUnits, ownUnits] = await Promise.all([
        fetchRelated('projects', row.developer_id, row.developer, row.slug, isAr),
        fetchRelatedUnits(row.developer_id, row.developer, null, isAr),
        fetchUnitsForProject(row.id, isAr)
      ]);
      related = [
        ...relProjects.map(r => ({ name: (isAr && r.name_ar) || r.name, url: linkUrl(r.slug, r.slug_ar, 'projects') })),
        ...relUnits.map(r => ({ name: (isAr && r.name_ar) || r.name, url: linkUrl(r.slug, r.slug_ar, 'units') }))
      ];
      ownUnitRows = ownUnits;
      projectUnits = ownUnits.map(r => ({ name: (isAr && r.name_ar) || r.name, url: linkUrl(r.slug, r.slug_ar, 'units') }));
    }
  } else {
    const name = pick('name', 'name_ar') || row.name;
    const customTitle = pick('seo_title', 'seo_title_ar');
    title = customTitle || `${name} — Aqar Factory`;
    description = pick('seo_description', 'seo_description_ar')
      || (richMode ? blocksToText(pick('description_blocks', 'description_blocks_ar')) : '')
      || pick('description', 'description_ar') || '';
    image = img(row.cover, 1200);
    // a unit doesn't always carry its own developer — many are only linked via
    // project_id, with the developer set on the parent project instead (see
    // richMode block below, which fetches the linked project and fills these in)
    let devId = row.developer_id, devName = row.developer;
    if (row.type) facts.push([isAr ? 'النوع' : 'Type', tr(row.type)]);
    if (row.badge) facts.push([isAr ? 'الوسم' : 'Badge', tr(row.badge)]);
    if (row.price) facts.push([isAr ? 'السعر' : 'Price', withCurrency(row.price, isAr)]);
    if (row.beds) facts.push([isAr ? 'غرف النوم' : 'Bedrooms', row.beds]);
    if (row.baths) facts.push([isAr ? 'دورات المياه' : 'Bathrooms', row.baths]);
    if (row.area) facts.push([isAr ? 'المساحة' : 'Area', row.area]);
    if (row.location) facts.push([isAr ? 'الموقع' : 'Location', tr(oneLanguage(row.location, isAr))]);
    bodyText = richMode ? (description + ' ' + blocksToText(pick('description_blocks', 'description_blocks_ar'))).trim() : description;
    if (richMode) {
      gallery = (row.gallery || []).map(g => img(g, 800));
      if (row.project_id) {
        const proj = await fetchById('projects', row.project_id, 'published_en,slug,slug_ar,name,name_ar,developer,developer_id,city,city_id');
        if (proj) {
          parentRow = proj;
          parentProject = { name: (isAr && proj.name_ar) || proj.name, url: linkUrl(proj.slug, proj.slug_ar, 'projects') };
          if (!devId && !devName) { devId = proj.developer_id; devName = proj.developer; }
        }
      }
      const relUnits = await fetchRelatedUnits(devId, devName, row.slug, isAr);
      related = relUnits.map(r => ({ name: (isAr && r.name_ar) || r.name, url: linkUrl(r.slug, r.slug_ar, 'units') }));
    }
    if (devName) facts.unshift([isAr ? 'المطوّر' : 'Developer', richMode ? await developerFact(devId, devName, isAr) : devName]);
  }
  // the city: a link to its page, in the facts and in the breadcrumb
  if (table !== 'blog_posts' && richMode) {
    const [cities, projects] = await Promise.all([allCities(), allProjectLinks(isAr)]);
    const dict = isAr ? await loadDict().catch(() => ({})) : {};
    city = SchemaHelpers.cityLink(SchemaHelpers.pageCity(row, parentRow, cities, projects), isAr, (s) => dict[s]);
    if (city) {
      const label = isAr ? 'المدينة' : 'City';
      const fact = [label, { text: city.name, href: 'https://www.aqar-factory.com' + city.href }];
      const at = facts.findIndex(([k]) => k === label);
      if (at >= 0) facts[at] = fact; else facts.push(fact);
    }
  }
  description = String(description || '').trim();
  bodyText = String(bodyText || '').trim();
  if (!description) description = table === 'projects'
    ? 'Aqar Factory project detail — gallery, key facts, amenities and location.'
    : table === 'units' ? 'Aqar Factory unit detail — gallery, price, specs and location.'
    : 'Aqar Factory blog — market insight, buying guides and stories from our team.';
  if (!bodyText) bodyText = description;

  // the exact clean-path URL that was requested IS the canonical form (old
  // ?id=/?slug= URLs already 301-redirected before reaching this code)
  const canonicalUrl = `https://www.aqar-factory.com${isAr ? '/ar' : ''}/${kindPath}/${encodeURIComponent(slugFromUrl)}`;

  // hreflang alternates — mirrors i18n.js's injectSeoLinks()/setCrossLangSlug(),
  // which only ever runs client-side after the page loads.
  const rawSlug = String(row.slug || '').replace(/^\/+|\/+$/g, '');
  const rawSlugAr = (HAS_SLUG_AR[table] && row.slug_ar) ? String(row.slug_ar).replace(/^\/+|\/+$/g, '') : rawSlug;
  // no English page: the language switch of the Arabic one leads to the English list instead
  const hreflangEn = SchemaHelpers.onEnglishSite(row) ? `https://www.aqar-factory.com/${kindPath}/${encodeURIComponent(rawSlug)}`
    : `https://www.aqar-factory.com/${kindPath}s.html`;
  const hreflangAr = `https://www.aqar-factory.com/ar/${kindPath}/${encodeURIComponent(rawSlugAr)}`;
  // an English page that would show Arabic text is left out of Google until it is translated, and
  // then there is no language pair to announce (same rule as the city / developer pages)
  const singleLanguage = !SchemaHelpers.hasEnglish(row, table);
  const noindex = singleLanguage && !isAr;

  // structured data — this was entirely absent from what a bot/AI crawler
  // actually receives (the only JSON-LD anywhere on the site was injected
  // client-side by project.js/unit.js/blog-post.js, invisible to Google's
  // first-pass crawl and every AI/preview bot, all of which are served by
  // this function instead of that client-rendered page). Projects/units are
  // things for sale, not articles — Product+Offer, not BlogPosting (the
  // client-side version had exactly this mistake too, copy-pasted from the
  // blog post page's own JSON-LD; fixed there as well).
  // Organization as its own top-level @graph node (not just nested inside
  // brand/seller/publisher) - a schema-testing tool only lists root-level
  // @type entities as "detected", so an Organization referenced only from
  // inside Product never showed up as its own type even though the data
  // was technically present. @id + references is the correct JSON-LD way
  // to point multiple entities at the same Organization without repeating it.
  const ORG_ID = 'https://www.aqar-factory.com/#organization';
  // the full company entity (logo, phone, address, hours, real social links —
  // the same node the home/contact pages carry), not just a name and a URL
  const company = await fetchCompany();
  const orgEntity = SchemaHelpers.companyNode(company);
  const orgRef = { '@id': ORG_ID };

  let jsonLd;
  if (table === 'blog_posts') {
    jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgEntity,
        {
          '@type': 'BlogPosting',
          mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
          headline: title, description, image: image || undefined,
          author: row.author_name ? { '@type': 'Person', name: row.author_name } : orgRef,
          publisher: orgRef,
          datePublished: row.published_at || undefined,
          dateModified: row.updated_at || row.published_at || undefined
        }
      ]
    };
  } else {
    const priceValue = Number(row.price_value) || 0;
    // the brand of a home is its developer (Aqar Factory is the seller); none known, no brand
    const devFact = facts.find(([k]) => k === (isAr ? 'المطوّر' : 'Developer'));
    const developerName = String((devFact && (devFact[1].text || devFact[1])) || '').trim();
    const productEntity = {
      '@type': 'Product',
      name: title, description, image: image || undefined, url: canonicalUrl,
      brand: developerName ? { '@type': 'Brand', name: developerName } : undefined,
      // An Offer without a real price is an incomplete offer (Search Console
      // warns about it and Google may ignore the page's markup), so it is only
      // written when the page has a price above zero.
      offers: priceValue > 0 ? {
        '@type': 'Offer', url: canonicalUrl, priceCurrency: 'EGP',
        price: priceValue,
        // off-plan projects and units that are not ready to move in are
        // pre-orders; only delivered stock is "in stock"
        availability: 'https://schema.org/' + ((kindPath === 'unit' ? !row.ready_to_move : row.status === 'Off-plan') ? 'PreOrder' : 'InStock'),
        seller: orgRef
      } : undefined
    };
    const graph = [orgEntity, productEntity];
    // Article only when there's real long-form content beyond the meta
    // description (bodyText = description + about/description_blocks text
    // in richMode) - a thin/duplicate Article entity is worse than none.
    if (richMode && bodyText && bodyText.length > description.length + 100) {
      graph.push({
        '@type': 'Article',
        headline: title, description, image: image || undefined,
        articleBody: bodyText,
        author: orgRef, publisher: orgRef,
        mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
        datePublished: row.created_at || undefined,
        dateModified: row.updated_at || row.created_at || undefined
      });
    }
    jsonLd = { '@context': 'https://schema.org', '@graph': graph };
  }

  // breadcrumb + FAQ - built by the same shared helpers the browser scripts
  // use; the page body, the FAQ and the visible breadcrumb all come from the
  // same content blocks so the markup always matches what's on the page
  const crumbKind = table === 'blog_posts' ? 'blog' : table === 'units' ? 'unit' : 'project';
  const crumbName = table === 'blog_posts' ? (pick('title', 'title_ar') || title) : (pick('name', 'name_ar') || row.name || title);
  const crumbNode = SchemaHelpers.breadcrumbNode(crumbKind, isAr, crumbName, canonicalUrl, city);
  jsonLd['@graph'].push(crumbNode);
  const bodyBlocks = !richMode ? null
    : table === 'blog_posts' ? pickBlocks('blocks', 'blocks_ar')
    : table === 'units' ? pickBlocks('description_blocks', 'description_blocks_ar')
    : pickBlocks('about_blocks', 'about_blocks_ar');
  // FAQs typed in the admin (projects/units): the visible accordion and the
  // FAQPage markup both come from this one list, in this page's language only.
  // Without any, fall back to Q&A found in the article text.
  const manualFaqs = (richMode && table !== 'blog_posts')
    ? SchemaHelpers.normalizeFaqs(isAr ? row.faqs_ar : row.faqs) : [];
  if (bodyBlocks) {
    const faq = SchemaHelpers.faqNode(SchemaHelpers.pageFaq(manualFaqs, bodyBlocks), canonicalUrl);
    if (faq) jsonLd['@graph'].push(faq);
  }

  if (shell) {
    const tpl = await fetchTemplate(kindPath);
    if (tpl) {
      const ogType = table === 'blog_posts' ? 'article' : 'website';
      const head =
        `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" href="/icon-96.png" sizes="96x96">
<link rel="icon" type="image/png" href="/icon-192.png" sizes="192x192">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="canonical" href="${esc(canonicalUrl)}">\n` +
        (singleLanguage ? '<meta name="aqar:alternates" content="none">\n'
          : `<link rel="alternate" hreflang="en" href="${esc(hreflangEn)}">\n<link rel="alternate" hreflang="ar" href="${esc(hreflangAr)}">\n<link rel="alternate" hreflang="x-default" href="${esc(hreflangEn)}">\n`) +
        (noindex ? '<meta name="robots" content="noindex,follow">\n' : '') +
        `<meta property="og:type" content="${ogType}">\n<meta property="og:site_name" content="Aqar Factory">\n<meta property="og:title" content="${esc(title)}">\n<meta property="og:description" content="${esc(description)}">\n<meta property="og:url" content="${esc(canonicalUrl)}">\n` +
        (image ? `<meta property="og:image" content="${esc(image)}">\n` : '') +
        `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">\n` +
        // same id project.js/unit.js/blog-post.js write to, so their
        // client-side refresh replaces this block instead of adding a second
        `<script type="application/ld+json" id="ldJson">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>\n</head>`;
      let page = tpl
        .replace(/<title[^>]*>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
        .replace(/<meta name="description" content="[^"]*"[^>]*>/, `<meta name="description" content="${esc(description)}">`)
        .replace('</head>', head);
      // the breadcrumb leads to the city (project.js / unit.js keep it that way)
      if (city) {
        page = page.replace(/(<div class="breadcrumb"[^>]*><a href="\/" data-i18n>[^<]*<\/a><span>\/<\/span>)<a href="(?:projects|units)\.html" data-i18n>[^<]*<\/a>/,
          (m, home) => `${home}<a id="crumbCity" href="${esc(city.href)}">${esc(city.name)}</a>`);
      }
      // an article's related articles and projects, as links in the first HTML
      if (table === 'blog_posts') {
        const cards = (list) => list.map(r => `<a class="blog-card" href="${esc(r.url.replace('https://www.aqar-factory.com', ''))}"><div class="blog-card-img"${r.cover ? ` style="background-image:url('${esc(img(r.cover, 800))}')"` : ''}></div><div class="blog-card-body"><h3>${esc(r.name)}</h3></div></a>`).join('');
        if (relatedArticles.length) page = page.replace('<div class="blog-grid" id="relatedPosts"></div>', () => `<div class="blog-grid" id="relatedPosts">${cards(relatedArticles)}</div>`);
        if (relatedProjects.length) {
          page = page.replace('<section class="related" id="relatedProjectsSection" hidden>', '<section class="related" id="relatedProjectsSection">')
            .replace('<div class="blog-grid" id="relatedProjects"></div>', () => `<div class="blog-grid" id="relatedProjects">${cards(relatedProjects)}</div>`);
        }
      }
      // an Arabic page arrives with its fixed texts in Arabic (and its links under /ar/)
      if (isAr) page = await toArabicHtml(page);
      // the language switch leads to this same page in the other language
      page = setLangSwitch(page, isAr, hreflangEn, hreflangAr);
      // the visible heading is a placeholder in the template ("Project",
      // "Unit", "Article") that the page script fills in; put the real name
      // in the HTML itself so crawlers and slow connections see it at once
      const h1Text = table === 'blog_posts' ? pick('title', 'title_ar') : pick('name', 'name_ar');
      if (h1Text) {
        page = page.replace(/(<h1 id="(?:projName|unitName|postTitle)")([^>]*>)[^<]*(<\/h1>)/,
          (m, a, b, c) => a + b.replace(/\s+data-i18n(?=[\s>])/, '') + esc(String(h1Text)) + c);
      }
      // Fill the rest of what a visitor sees first — breadcrumb name, location,
      // tagline, the About / description text and the cover photo — so the raw
      // HTML (and a visitor on a slow connection) shows the real page, not an
      // empty frame until project.js / unit.js have fetched the data. The page
      // script later replaces each of these with its own rendering.
      const nameText = esc(String(h1Text || ''));
      const fill = (needle, replacement) => { if (page.includes(needle)) page = page.replace(needle, () => replacement); };
      if (table !== 'blog_posts') {
        if (nameText) fill('<b id="crumbName">' + (table === 'units' ? 'Unit' : 'Project') + '</b>', `<b id="crumbName">${nameText}</b>`);
        if (table === 'projects' && row.tagline) fill('<p class="detail-tagline" id="tagline"></p>', `<p class="detail-tagline" id="tagline">${esc(row.tagline)}</p>`);
        const aboutHtml = (bodyBlocks && blocksToSafeHtml(bodyBlocks, String(h1Text || ''), isAr ? 'صورة' : 'photo', true))
          || (table === 'units' && description ? `<p>${esc(description)}</p>` : '');
        if (aboutHtml) {
          fill(table === 'units' ? '<div id="description" class="rich-content"></div>' : '<div id="about" class="rich-content"></div>',
            `<div id="${table === 'units' ? 'description' : 'about'}" class="rich-content">${aboutHtml}</div>`);
        }
      }
      const devFactValue = (facts.find(([k]) => k === (isAr ? 'المطوّر' : 'Developer')) || [])[1];
      page = fillVisitorParts(page, { table, row, isAr, tr, city, developer: devFactValue, parentProject, ownUnits: ownUnitRows });
      const coverUrl = img(row.cover, 1600);
      if (coverUrl) {
        page = page.replace(/(<div class="detail-hero-img" id="heroImg"[^>]*>)(<\/div>)/, (m, open, close) =>
          `${open}<img class="pg-slide active" src="${esc(coverUrl)}" alt="${nameText}" width="1600" height="900" fetchpriority="high" decoding="async">${close}`);
      }
      if (manualFaqs.length) {
        // the FAQ section is hidden and empty in the template; fill and show
        // it here so the answers are in the raw HTML, not only added by
        // project.js/unit.js afterwards (which then re-renders the same list)
        page = page
          .replace(/<section class="faq-section" id="faqSection" hidden>/, '<section class="faq-section" id="faqSection">')
          .replace('<div class="faq-list" id="faqList"></div>', `<div class="faq-list" id="faqList">${SchemaHelpers.faqItemsHtml(manualFaqs)}</div>`);
        if (isAr) page = page.replace('data-i18n>Frequently Asked Questions</h2>', 'data-i18n>الأسئلة الشائعة</h2>');
      }
      return sendHtml(res, 200, page, 'public, max-age=0, s-maxage=3600, stale-while-revalidate=604800');
    }
    // template unreachable: fall through to the crawler page rather than fail
  }

  const html = pageHTML({
    title, description, image, facts, bodyText, bodyBlocks, amenities, gallery, consultants, brochurePdf, related, projectUnits,
    faqPairs: manualFaqs, parentProject, crumb: crumbNode.itemListElement, relatedArticles, relatedProjects, noindex, singleLanguage,
    url: canonicalUrl, canonicalUrl, hreflangEn, hreflangAr, isAr, jsonLd,
    type: table === 'blog_posts' ? 'article' : 'website'
  });

  // An hour fresh at the edge, then up to a week of serving the last copy
  // instantly while refreshing in the background. This was 30s/120s, which
  // meant effectively every Googlebot visit (each URL is crawled every few
  // days at most) missed the cache and waited ~0.65s for a full database
  // render - and Google throttles crawling on slow responses. An admin edit
  // still reaches crawlers within the hour.
  sendHtml(res, 200, html, 'public, max-age=0, s-maxage=3600, stale-while-revalidate=604800');
}

module.exports = async function handler(req, res) {
  const params = new URL(req.url, 'https://internal').searchParams;
  const mode = params.get('mode');
  if (mode === 'static') return handleStatic(req, res, params);
  if (mode === 'detail') return handleDetail(req, res, params);
  res.status(400).json({ error: 'bad_mode' });
};
