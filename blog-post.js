/* ============================================================
   AQAR FACTORY — Blog article detail: populate from ?slug
   ============================================================ */
const params = new URLSearchParams(location.search);
const pathMatch = location.pathname.match(/\/blog\/([^/]+)\/?$/);
const slug = params.get('slug') || (pathMatch && decodeURIComponent(pathMatch[1]));

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const arrowSVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M7 17 17 7M9 7h8v8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const isAr = () => !!(window.i18n && window.i18n.lang === 'ar');
// prefer the Arabic field when the site is in Arabic mode and it's filled in,
// otherwise fall back to the English one — same pattern as the homepage's
// bilingual hero/stats/cta content
function pick(p, key, arKey) {
  if (isAr()) {
    const v = p[arKey];
    if (Array.isArray(v) ? v.length : v) return v;
  }
  return p[key];
}

// injects/updates a single <script type="application/ld+json"> in <head> —
// JSON.stringify silently drops any key whose value is `undefined`, so
// callers can freely include optional fields without a manual filter pass
function injectJsonLd(data) {
  let el = document.getElementById('ldJson');
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = 'ldJson';
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const lang = (window.i18n && window.i18n.lang) || 'en';
  return d.toLocaleDateString(lang === 'ar' ? 'ar' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

let ALL = [];
let post = null;

// block rendering (heading/paragraph/image/quote/list/video/table/icon-row/
// divider/callout/columns/button) lives in the shared blocks-render.js
// (window.renderBlocks) so this article page and the project detail page
// never drift apart.

function cardHTML(p) {
  const tags = (pick(p, 'tags', 'tagsAr') || []).map(tag => `<span class="blog-tag">${tag}</span>`).join('');
  return `
  <a class="blog-card reveal" href="${window.buildUrl('blog', p)}">
    <div class="blog-card-img" style="background-image:url('${U(p.cover, window.screenWidth(640, 960))}')"></div>
    <div class="blog-card-body">
      ${tags ? `<div class="blog-card-tags">${tags}</div>` : ''}
      <h3>${pick(p, 'title', 'titleAr') || ''}</h3>
      <p class="blog-card-excerpt">${pick(p, 'excerpt', 'excerptAr') || ''}</p>
      <div class="blog-card-foot">
        <span class="blog-card-date">${formatDate(p.publishedAt)}</span>
        <span class="arrow">${arrowSVG}</span>
      </div>
    </div>
  </a>`;
}

// a card for a project an article is about
function projectCard(p) {
  const name = pick(p, 'name', 'nameAr') || '';
  return `
  <a class="blog-card reveal" href="${window.buildUrl('project', p)}">
    <div class="blog-card-img" style="background-image:url('${U(p.cover, window.screenWidth(640, 960))}')"></div>
    <div class="blog-card-body">
      <h3>${name}</h3>
      <p class="blog-card-excerpt">${window.cityText ? window.cityText(p.city || '') : (p.city || '')}</p>
      <div class="blog-card-foot"><span class="blog-card-date">${p.developer || ''}</span><span class="arrow">${arrowSVG}</span></div>
    </div>
  </a>`;
}
function fill(wrap, html) {
  wrap.innerHTML = html;
  [...wrap.children].forEach(el => {
    if (revealObserver) {
      if (el.getBoundingClientRect().top >= innerHeight) el.classList.add('wait');
      revealObserver.observe(el);
    } else el.classList.add('in');
  });
}
// related articles and projects, chosen the same way as in the server-sent page
async function showRelated() {
  const SH = window.SchemaHelpers, S = window.store;
  const wrap = document.getElementById('relatedPosts');
  const projectsWrap = document.getElementById('relatedProjects');
  const section = document.getElementById('relatedProjectsSection');
  let projects = [], cities = [], developers = [];
  try {
    [projects, cities, developers] = await Promise.all([S.getProjects(), S.getCities(), S.getDevelopers()]);
  } catch (_) { /* articles only */ }
  if (window.registerCities) window.registerCities(cities);
  const found = SH && SH.relatedForPost ? SH.relatedForPost(post, ALL, projects, cities, developers)
    : { posts: ALL.filter(p => p.id !== post.id).slice(0, 3), projects: [] };
  if (wrap) {
    if (found.posts.length) fill(wrap, found.posts.map(cardHTML).join(''));
    else if (wrap.closest('.related')) wrap.closest('.related').hidden = true;
  }
  if (projectsWrap && section && found.projects.length) {
    section.hidden = false;
    fill(projectsWrap, found.projects.map(projectCard).join(''));
  }
}

function populate() {
  const title = pick(post, 'title', 'titleAr') || '';
  const excerpt = pick(post, 'excerpt', 'excerptAr') || '';
  const customTitle = pick(post, 'seoTitle', 'seoTitleAr');
  document.title = customTitle || `${title} — Aqar Factory`;
  const metaDesc = document.querySelector('meta[name="description"]');
  const desc = pick(post, 'seoDescription', 'seoDescriptionAr') || excerpt;
  if (metaDesc && desc) metaDesc.setAttribute('content', desc);
  // canonical/hreflang are handled generically (and language-aware) by
  // i18n.js's injectSeoLinks() — see the note in project.js's populate().

  // Organization is its own top-level @graph node (not just nested inside
  // author/publisher) so schema-testing tools that only report root-level
  // @type entities actually detect it — same structure as project.js/
  // unit.js/api/bot-render.js.
  const ORG_ID = 'https://www.aqar-factory.com/#organization';
  let orgEntity = {
    '@id': ORG_ID, '@type': 'Organization', name: 'Aqar Factory', url: 'https://www.aqar-factory.com/',
    logo: COMPANY.logo ? { '@type': 'ImageObject', url: UL(COMPANY.logo) } : undefined
  };
  // the server already put the full company entity in this block; keep it
  try {
    const prev = JSON.parse(document.getElementById('ldJson').textContent);
    const full = (prev['@graph'] || []).find(n => n && n['@id'] === ORG_ID && (n.telephone || n.sameAs));
    if (full) orgEntity = full;
  } catch (_) { /* keep the plain entity */ }
  const orgRef = { '@id': ORG_ID };
  const graph = [
    orgEntity,
    {
      '@type': 'BlogPosting',
      mainEntityOfPage: { '@type': 'WebPage', '@id': location.href },
      headline: customTitle || title,
      description: desc || undefined,
      image: post.cover ? UL(post.cover) : undefined,
      author: post.authorName ? { '@type': 'Person', name: post.authorName, url: 'https://www.aqar-factory.com/about.html' } : orgRef,
      publisher: orgRef,
      datePublished: post.publishedAt || undefined,
      dateModified: post.updatedAt || post.publishedAt || undefined
    }
  ];
  const SH = window.SchemaHelpers;
  if (SH) {
    const pageUrl = SH.SITE + location.pathname;
    graph.push(SH.breadcrumbNode('blog', isAr(), title, pageUrl));
    const faq = SH.faqNode(SH.extractFaq(pick(post, 'blocks', 'blocksAr')), pageUrl);
    if (faq) graph.push(faq);
  }
  injectJsonLd({ '@context': 'https://schema.org', '@graph': graph });

  document.getElementById('heroImg').style.backgroundImage = `url('${U(post.cover, window.screenWidth(960, 1600))}')`;
  document.getElementById('postTitle').textContent = title;
  document.getElementById('postTitle').removeAttribute('data-i18n');
  document.getElementById('crumbTitle').textContent = title;

  document.getElementById('postTags').innerHTML = (pick(post, 'tags', 'tagsAr') || [])
    .map(tag => `<span class="blog-tag">${esc(tag)}</span>`).join('');

  document.getElementById('authorName').textContent = post.authorName || '';
  document.getElementById('postDate').textContent = formatDate(post.publishedAt);

  document.getElementById('articleBody').innerHTML = window.renderBlocks(pick(post, 'blocks', 'blocksAr'));

  showRelated();
  // signals to the headless-render prerender step (api/prerender.js) that
  // the async Supabase fetch + DOM population above has actually finished
  document.body.setAttribute('data-prerendered-ready', '1');
}

const revealObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver(es => es.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add('in'); revealObserver.unobserve(en.target); }
    }), { threshold: .16 })
  : null;

let COMPANY = {};

(async function () {
  try {
    const [posts, company] = await Promise.all([window.store.getBlogPosts(), window.store.getCompany ? window.store.getCompany() : {}]);
    ALL = posts;
    COMPANY = company || {};
  } catch (e) { ALL = (window.FALLBACK && window.FALLBACK.blogPosts) || []; }
  if (!ALL || !ALL.length) ALL = (window.FALLBACK && window.FALLBACK.blogPosts) || [];
  // an unmatched ?slug= must NOT silently render a different, unrelated
  // post under the wrong URL — redirect away instead (this `if` used to be
  // unreachable dead code because of a `|| ALL[0]` fallback above it)
  post = ALL.find(p => p.id === slug);
  if (!post) { location.href = 'blog.html'; return; }
  populate();
})();

/* ---------- header + mobile nav ---------- */
const nav = document.getElementById('nav');
const navToggle = document.getElementById('navToggle');
navToggle.addEventListener('click', () => nav.classList.toggle('open'));
nav.addEventListener('click', e => { if (e.target.tagName === 'A') nav.classList.remove('open'); });
document.addEventListener('click', e => {
  if (nav.classList.contains('open') && !nav.contains(e.target) && !navToggle.contains(e.target)) nav.classList.remove('open');
});

const header = document.getElementById('header');
const onHeaderScroll = () => header.classList.toggle('scrolled', window.scrollY > 30);
onHeaderScroll();
window.addEventListener('scroll', onHeaderScroll, { passive: true });
