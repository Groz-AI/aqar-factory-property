/* ============================================================
   AQAR FACTORY — Unit detail: populate from ?id, gallery lightbox
   ============================================================ */
const params = new URLSearchParams(location.search);
const pathMatch = location.pathname.match(/\/unit\/([^/]+)\/?$/);
const id = params.get('id') || (pathMatch && decodeURIComponent(pathMatch[1]));

const pinSVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11Z" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="10" r="2.5" stroke="currentColor" stroke-width="1.6"/></svg>`;
const arrowSVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M7 17 17 7M9 7h8v8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const isAr = () => !!(window.i18n && window.i18n.lang === 'ar');
function pick(u, key, arKey) {
  if (isAr()) {
    const v = u[arKey];
    if (Array.isArray(v) ? v.length : v) return v;
  }
  return u[key];
}
// paragraph/heading block text is trusted HTML (bold/italic/link formatting
// from the rich-text toolbar — see blocks-render.js), so it must be
// stripped down to plain text before use in a <meta description> or a
// JSON-LD string field, neither of which should ever contain markup
function stripHtml(html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html || '';
  return tmp.textContent || '';
}
function blocksToText(blocks) {
  return (blocks || []).map(b => b && b.text ? stripHtml(b.text) : '').filter(Boolean).join(' ');
}

// injects/updates a single <script type="application/ld+json"> in <head> —
// JSON.stringify silently drops any key whose value is `undefined`, so
// callers can freely include optional fields (image, offers, address…)
// without a manual "is this set?" filter pass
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

function unitImages(u) {
  const imgs = (u.gallery || []).filter(Boolean);
  return imgs.length ? imgs.slice(0, 6) : [u.cover].filter(Boolean);
}
function cycleGalleries(scopeSel, hoverSel, baseInterval) {
  document.querySelectorAll(scopeSel + ' [data-gallery]').forEach((box, idx) => {
    const slides = box.querySelectorAll('.pg-slide');
    const dots = box.querySelectorAll('.pg-dots i');
    if (slides.length < 2) return;
    let i = 0;
    const advance = () => {
      slides[i].classList.remove('active');
      if (dots[i]) dots[i].classList.remove('on');
      i = (i + 1) % slides.length;
      window.loadSlide && window.loadSlide(slides[i]);
      slides[i].classList.add('active');
      window.loadSlide && window.loadSlide(slides[(i + 1) % slides.length]);
      if (dots[i]) dots[i].classList.add('on');
    };
    const run = (ms) => { if (box._tid) clearInterval(box._tid); box._tid = setInterval(advance, ms); };
    run(baseInterval + idx * 350);
    const host = box.closest(hoverSel);
    if (host) {
      host.addEventListener('mouseenter', () => { advance(); run(1800); });
      host.addEventListener('mouseleave', () => { run(baseInterval + idx * 350); });
    }
  });
}

let ALL = [];
let ALL_PROJECTS = [];
let unit = null;
let linkedProject = null;

let CITIES = [];
// the link to this unit's city page (its own city, else its project's)
const unitCity = () => {
  const SH = window.SchemaHelpers;
  return SH && SH.pageCity ? SH.cityLink(SH.pageCity(unit, linkedProject, CITIES, ALL_PROJECTS), isAr(), (s) => (window.t ? window.t(s) : s)) : null;
};
// breadcrumb, fact list and structured data of the city; called again once the project is known
function showCity() {
  const city = unitCity();
  if (!city) return;
  const link = document.querySelector('.breadcrumb a:nth-of-type(2)');
  if (link) { link.id = 'crumbCity'; link.href = city.href; link.textContent = city.name; link.removeAttribute('data-i18n'); }
  const list = document.getElementById('factList');
  if (list) {
    let row = document.getElementById('factCity');
    if (!row) { row = document.createElement('div'); row.id = 'factCity'; list.appendChild(row); }
    row.innerHTML = `<dt>${t('City')}</dt><dd><a class="dev-link" href="${city.href}">${esc(city.name)}</a></dd>`;
  }
  try {
    const node = document.getElementById('ldJson');
    const data = JSON.parse(node.textContent);
    const SH = window.SchemaHelpers;
    data['@graph'] = data['@graph'].map(n => (n['@type'] === 'BreadcrumbList'
      ? SH.breadcrumbNode('unit', isAr(), pick(unit, 'name', 'nameAr') || unit.name, SH.SITE + location.pathname, city) : n));
    node.textContent = JSON.stringify(data);
  } catch (_) { /* no structured data yet */ }
}

// the brand of a home is its developer (its own, or its project's); the name the server wrote is kept
function developerBrand() {
  try {
    const prev = JSON.parse(document.getElementById('ldJson').textContent);
    const brand = (prev['@graph'] || []).map(n => n && n.brand).find(b => b && b['@type'] === 'Brand');
    if (brand) return brand;
  } catch (_) { /* no server block */ }
  const name = unit.developer || (linkedProject && linkedProject.developer);
  return name ? { '@type': 'Brand', name } : undefined;
}

function populate() {
  const customTitle = pick(unit, 'seoTitle', 'seoTitleAr');
  document.title = customTitle || `${pick(unit, 'name', 'nameAr') || unit.name} — Aqar Factory`;
  const metaDesc = document.querySelector('meta[name="description"]');
  const descBlocks = pick(unit, 'descriptionBlocks', 'descriptionBlocksAr');
  const desc = pick(unit, 'seoDescription', 'seoDescriptionAr') || blocksToText(descBlocks) || pick(unit, 'description', 'descriptionAr') || '';
  if (metaDesc && desc) metaDesc.setAttribute('content', desc.length > 160 ? desc.slice(0, 157) + '…' : desc);
  // canonical/hreflang are handled generically (and language-aware) by
  // i18n.js's injectSeoLinks() — see the note in project.js's populate().
  // Same slug_ar override as project.js when this unit has its own Arabic
  // slug, including the address-bar self-correction — see setCrossLangSlug().
  if (window.i18n && window.i18n.setCrossLangSlug && (unit.slugAr && unit.slugAr !== unit.id)) {
    window.i18n.setCrossLangSlug(isAr() ? unit.slugAr : unit.id, isAr() ? unit.id : unit.slugAr);
  }
  if (window.i18n && window.i18n.setNoEnglish && unit.publishedEn === false) window.i18n.setNoEnglish('/units.html');

  // a unit is a thing for sale, not an article — Product+Offer, not
  // BlogPosting (copy-pasted from the blog post page originally; same
  // fix applied server-side in api/bot-render.js, which is what a real
  // crawler actually receives). Organization is its own top-level @graph
  // node (not just nested inside brand/seller) so schema-testing tools
  // that only report root-level @type entities actually detect it — same
  // reasoning and structure as api/bot-render.js.
  const ORG_ID = 'https://www.aqar-factory.com/#organization';
  let orgEntity = { '@id': ORG_ID, '@type': 'Organization', name: 'Aqar Factory', url: 'https://www.aqar-factory.com/' };
  // the server already put the full company entity (logo, phone, address,
  // socials) in this block; keep it instead of replacing it with a bare one
  try {
    const prev = JSON.parse(document.getElementById('ldJson').textContent);
    const full = (prev['@graph'] || []).find(n => n && n['@id'] === ORG_ID && (n.telephone || n.logo || n.sameAs));
    if (full) orgEntity = full;
  } catch (_) { /* first run: keep the plain entity */ }
  const orgRef = { '@id': ORG_ID };
  const unitTitle = customTitle || pick(unit, 'name', 'nameAr') || unit.name;
  const productEntity = {
    '@type': 'Product',
    name: unitTitle,
    description: desc || undefined,
    image: unit.cover ? UL(unit.cover) : undefined,
    url: location.href,
    brand: developerBrand(),
    // only with a real price: an Offer without one is incomplete markup
    offers: unit.priceValue > 0 ? {
      '@type': 'Offer', url: location.href, priceCurrency: 'EGP',
      price: unit.priceValue,
      availability: 'https://schema.org/' + (unit.readyToMove ? 'InStock' : 'PreOrder'),
      seller: orgRef
    } : undefined
  };
  const graph = [orgEntity, productEntity];
  // Article only when there's real long-form content, not a thin one-liner
  // - checked against an absolute length, not against desc: when
  // seoDescription is empty, desc itself falls back to this exact same
  // blocksToText() call, so comparing the two would always be a no-op tie.
  const articleBody = blocksToText(descBlocks);
  if (articleBody.length > 300) {
    graph.push({
      '@type': 'Article',
      headline: unitTitle, description: desc || undefined,
      image: unit.cover ? UL(unit.cover) : undefined,
      articleBody, author: orgRef, publisher: orgRef,
      mainEntityOfPage: { '@type': 'WebPage', '@id': location.href }
    });
  }
  const SH = window.SchemaHelpers;
  if (SH) {
    const pageUrl = SH.SITE + location.pathname;
    graph.push(SH.breadcrumbNode('unit', isAr(), pick(unit, 'name', 'nameAr') || unit.name, pageUrl));
    const faq = SH.faqNode(SH.pageFaq(isAr() ? unit.faqsAr : unit.faqs, descBlocks), pageUrl);
    if (faq) graph.push(faq);
  }

  // typed FAQs, shown click-to-open between the content and "More Units".
  // Each language shows only its own list — never the other language's.
  const faqPairs = SH ? SH.normalizeFaqs(isAr() ? unit.faqsAr : unit.faqs) : [];
  const faqSection = document.getElementById('faqSection');
  if (faqSection) {
    document.getElementById('faqList').innerHTML = SH ? SH.faqItemsHtml(faqPairs) : '';
    faqSection.hidden = !faqPairs.length;
  }
  injectJsonLd({ '@context': 'https://schema.org', '@graph': graph });

  const heroImg = document.getElementById('heroImg');
  if (heroImg._tid) clearInterval(heroImg._tid);
  const heroImgs = unitImages(unit);
  heroImg.innerHTML = heroImgs.map((g, n) =>
    `<div class="pg-slide${n === 0 ? ' active' : ''}" style="background-image:url('${U(g, window.screenWidth(960, 1600))}')"></div>`).join('');

  document.getElementById('unitName').textContent = pick(unit, 'name', 'nameAr') || unit.name;
  document.getElementById('crumbName').textContent = pick(unit, 'name', 'nameAr') || unit.name;
  document.getElementById('unitLoc').innerHTML = `${pinSVG}${window.biText(unit.location || '')}`;
  document.getElementById('badges').innerHTML = `
    <span class="dbadge dark">${unit.type ? t(unit.type) : ''}</span>
    ${unit.badge ? `<span class="dbadge">${t(unit.badge)}</span>` : ''}`;

  document.getElementById('description').innerHTML = (descBlocks && descBlocks.length)
    ? window.renderBlocks(descBlocks)
    : `<p>${t('No description yet.')}</p>`;

  const priceEl = document.getElementById('price');
  if (unit.price) { priceEl.innerHTML = `<small>${t('Price')}</small>${window.formatPrice ? window.formatPrice(unit.price) : unit.price}`; priceEl.hidden = false; }
  else { priceEl.hidden = true; }

  const sidebarContact = document.getElementById('sidebarContact');
  if (sidebarContact && window.cardContact) {
    sidebarContact.innerHTML = window.cardContact.markup(pick(unit, 'name', 'nameAr') || unit.name, { inline: true });
    window.cardContact.wire(sidebarContact);
  }
  if (window.waFab) window.waFab.setMessage(`${t("Hi! I'm interested in")} ${pick(unit, 'name', 'nameAr') || unit.name} — ${t('could you share more details?')}`);

  const facts = [
    ['Type', unit.type ? t(unit.type) : ''],
    ['Bedrooms', unit.beds],
    ['Bathrooms', unit.baths],
    ['Area', unit.area],
    ['Location', window.biText(unit.location || '')]
  ];
  // the city row the server wrote stays until showCity() can draw it again (it may need the project)
  const cityRow = document.getElementById('factCity');
  document.getElementById('factList').innerHTML = facts
    .filter(([, v]) => v)
    .map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${v}</dd></div>`).join('');
  if (cityRow) document.getElementById('factList').appendChild(cityRow);

  const galleryEl = document.getElementById('gallery');
  galleryEl.innerHTML = (unit.gallery || []).map((g, i) =>
    `<figure data-idx="${i}"><img src="${U(g, 800)}"${window.imgSet(g, window.SIZES.card)} alt="${esc(pick(unit, 'name', 'nameAr') || unit.name)} photo ${i + 1}" width="800" height="600" loading="lazy" /></figure>`).join('');

  showCity();
  cycleGalleries('#detailHero', '.detail-hero', 7000);
  window.scrollTo(0, 0);
}

// the "Part of <Project>" banner, "related units" and "same developer"
// sections all need the full projects/units lists (to resolve the linked
// project and find other rows matching it), which are fetched in the
// background AFTER populate() already showed the unit itself — see the
// boot IIFE. Kept separate so the primary content never waits on a
// full-table fetch just to paint. The banner stays hidden (its static
// HTML default) until this runs.
function populateRelatedSections() {
  const banner = document.getElementById('projectBanner');
  linkedProject = unit.projectId ? ALL_PROJECTS.find(p => p.dbId === unit.projectId) : null;
  if (linkedProject) {
    banner.href = window.buildUrl('project', linkedProject);
    document.getElementById('projectBannerName').textContent = pick(linkedProject, 'name', 'nameAr') || linkedProject.name;
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
  showCity();

  renderRelated();
  renderDeveloperPicks();
  // signals to the headless-render prerender step (api/prerender.js) that
  // the async Supabase fetches + DOM population above have actually finished
  document.body.setAttribute('data-prerendered-ready', '1');
}

/* ---- lightbox ---- */
const lb = document.getElementById('lightbox');
const lbImg = document.getElementById('lbImg');
const lbCount = document.getElementById('lbCount');
let lbIndex = 0;
function gallery() { return (unit && unit.gallery) || []; }
function openLb(i) {
  const g = gallery();
  if (!g.length) return;
  lbIndex = (i + g.length) % g.length;
  lbImg.src = U(g[lbIndex], 1600);
  lbCount.textContent = `${String(lbIndex + 1).padStart(2, '0')} / ${String(g.length).padStart(2, '0')}`;
  lb.classList.add('open');
  lb.setAttribute('aria-hidden', 'false');
}
function closeLb() { lb.classList.remove('open'); lb.setAttribute('aria-hidden', 'true'); }
document.getElementById('gallery').addEventListener('click', e => {
  const fig = e.target.closest('figure');
  if (fig) openLb(+fig.dataset.idx);
});
document.getElementById('lbClose').addEventListener('click', closeLb);
document.getElementById('lbNext').addEventListener('click', () => openLb(lbIndex + 1));
document.getElementById('lbPrev').addEventListener('click', () => openLb(lbIndex - 1));
lb.addEventListener('click', e => { if (e.target === lb) closeLb(); });
document.addEventListener('keydown', e => {
  if (!lb.classList.contains('open')) return;
  if (e.key === 'Escape') closeLb();
  if (e.key === 'ArrowRight') openLb(lbIndex + 1);
  if (e.key === 'ArrowLeft') openLb(lbIndex - 1);
});

/* ---- related units ---- */
function unitCardHTML(u) {
  const imgs = unitImages(u);
  const slides = imgs.map((g, n) =>
    `<div class="pg-slide${n === 0 ? ' active' : ''}" data-bg="${U(g, window.screenWidth(640, 960))}"></div>`).join('');
  const dots = imgs.length > 1
    ? `<div class="pg-dots">${imgs.map((_, n) => `<i class="${n === 0 ? 'on' : ''}"></i>`).join('')}</div>` : '';
  return `
  <a class="pcard" href="${window.buildUrl('unit', u)}">
    <div class="pcard-img" data-gallery>
      ${slides}<div class="pg-shade"></div>
      <span class="pcard-cat">${u.type ? t(u.type) : ''}</span>
      ${dots}${window.cardContact ? window.cardContact.markup(pick(u, 'name', 'nameAr')) : ''}
    </div>
    <div class="pcard-body">
      <h3>${pick(u, 'name', 'nameAr')}</h3>
      <p class="pcard-loc">${pinSVG}${u.location || ''}</p>
      <div class="pcard-foot"><span class="pcard-price">${window.formatPrice ? window.formatPrice(u.price) : (u.price || '')}</span><span class="arrow">${arrowSVG}</span></div>
    </div>
  </a>`;
}

function renderRelated() {
  const grid = document.getElementById('related');
  grid.querySelectorAll('[data-gallery]').forEach(b => { if (b._tid) clearInterval(b._tid); });
  const related = ALL
    .filter(u => u.id !== unit.id)
    .sort((a, b) => (b.type === unit.type) - (a.type === unit.type) || (b.projectId === unit.projectId) - (a.projectId === unit.projectId))
    .slice(0, 3);
  grid.innerHTML = related.map(unitCardHTML).join('');
  cycleGalleries('#related', '.pcard', 4000);
  if (window.cardContact) window.cardContact.wire(grid);
}

/* ---- more units from the same developer ---- */
// true when both sides resolve to the same developer — prefers the linked
// developer_id (exact, immune to spelling/casing) and only falls back to a
// plain name match for any legacy row that predates the linked-developer
// migration and hasn't been assigned one yet
function sameDeveloper(a, b) {
  if (!a || !b) return false;
  if (a.developerId && b.developerId) return a.developerId === b.developerId;
  return !!a.developer && a.developer === b.developer;
}

function renderDeveloperPicks() {
  const section = document.getElementById('devPicksSection');
  const grid = document.getElementById('devPicks');
  if (!section || !grid) return;
  // a unit's developer is its own direct pick if set, otherwise inherited
  // from its linked project (same fallback order used to compute this once
  // for display purposes elsewhere on the page)
  const self = (unit.developerId || unit.developer) ? unit : linkedProject;
  if (!self || (!self.developerId && !self.developer)) { section.hidden = true; return; }
  const developerLabel = self.developer || '';

  const devUnits = ALL.filter(u => {
    if (u.id === unit.id) return false;
    if (sameDeveloper(u, self)) return true;
    const uProject = u.projectId ? ALL_PROJECTS.find(p => p.dbId === u.projectId) : null;
    return sameDeveloper(uProject, self);
  });
  if (!devUnits.length) { section.hidden = true; return; }

  section.hidden = false;
  document.getElementById('devPicksTitle').textContent = `${t('More from')} ${developerLabel}`;
  if (window.linkDeveloper) window.linkDeveloper(document.getElementById('devPicksTitle'), self.developerId, self.developer, `${t('More from')} `);
  grid.querySelectorAll('[data-gallery]').forEach(b => { if (b._tid) clearInterval(b._tid); });
  grid.innerHTML = devUnits.map(unitCardHTML).join('');
  cycleGalleries('#devPicks', '.pcard', 4000);
  if (window.cardContact) window.cardContact.wire(grid);
}

/* ---- nav ---- */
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

let COMPANY = {};

/* ---- boot ----
   fetch just the one unit by slug first (fast, indexed) so the page can
   paint real content immediately, instead of waiting on every published
   project + unit in the database just to find one row by scanning in JS.
   The full lists are only needed for the project-banner/"related"/"same
   developer" sections further down the page, so those load in the
   background afterward. */
(async function () {
  try {
    const [u, company, cities] = await Promise.all([
      window.store.getUnitBySlug ? window.store.getUnitBySlug(id) : null,
      window.store.getCompany ? window.store.getCompany() : {},
      window.store.getCities ? window.store.getCities().catch(() => []) : []
    ]);
    unit = u;
    CITIES = cities || [];
    COMPANY = company || {};
  } catch (e) { unit = null; }

  // an unmatched ?id= (deleted/renamed/mistyped) must NOT silently render a
  // different, unrelated unit under the wrong URL — that's exactly the kind
  // of "wrong content at this URL" signal that confuses Google's indexing,
  // on top of just being wrong for real visitors
  if (!unit) {
    document.title = `${t('Unit not found')} — Aqar Factory`;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    document.getElementById('unitName').textContent = t('Unit not found');
    const layout = document.querySelector('.detail-layout');
    if (layout) layout.style.display = 'none';
    const related = document.querySelector('.related');
    if (related) related.style.display = 'none';
    return;
  }
  populate();

  try {
    const [units, projects] = await Promise.all([
      window.store.getUnits ? window.store.getUnits() : [],
      window.store.getProjects ? window.store.getProjects() : []
    ]);
    ALL = units || [];
    ALL_PROJECTS = projects || [];
  } catch (e) { ALL = []; ALL_PROJECTS = []; }
  populateRelatedSections();
})();
