/* ============================================================
   REALTEEK — Project detail: populate from ?id, gallery lightbox
   ============================================================ */
const params = new URLSearchParams(location.search);
const pathMatch = location.pathname.match(/\/project\/([^/]+)\/?$/);
const id = params.get('id') || (pathMatch && decodeURIComponent(pathMatch[1]));

const pinSVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11Z" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="10" r="2.5" stroke="currentColor" stroke-width="1.6"/></svg>`;
const checkSVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const arrowSVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M7 17 17 7M9 7h8v8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const statusClass = s => (s || '').toLowerCase().replace(/[^a-z]/g, '-');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const isAr = () => !!(window.i18n && window.i18n.lang === 'ar');
// prefer the Arabic "about" blocks when the site is in Arabic mode and
// they're filled in, otherwise fall back to the English ones — same
// pattern as the blog article's bilingual title/excerpt/tags/blocks
function pick(p, key, arKey) {
  if (isAr()) {
    const v = p[arKey];
    if (Array.isArray(v) ? v.length : v) return v;
  }
  return p[key];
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

/* ---------- animated cover: cross-fades through the project's own gallery ---------- */
function projectImages(p) {
  const imgs = (p.gallery || []).filter(Boolean);
  return imgs.length ? imgs.slice(0, 6) : [p.cover].filter(Boolean);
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
let ALL_UNITS = [];
let project = null;

// the brand of a home is its developer; the name the server wrote (Arabic on /ar) is kept
function developerBrand() {
  try {
    const prev = JSON.parse(document.getElementById('ldJson').textContent);
    const brand = (prev['@graph'] || []).map(n => n && n.brand).find(b => b && b['@type'] === 'Brand');
    if (brand) return brand;
  } catch (_) { /* no server block */ }
  return project.developer ? { '@type': 'Brand', name: project.developer } : undefined;
}

function populate() {
  const customTitle = pick(project, 'seoTitle', 'seoTitleAr');
  document.title = customTitle || `${pick(project, 'name', 'nameAr') || project.name} — Aqar Factory`;
  const metaDesc = document.querySelector('meta[name="description"]');
  // aboutBlocks/aboutBlocksAr is checked before tagline: tagline has no
  // Arabic-specific counterpart, so whichever language it happens to be
  // written in was leaking onto the other language's page whenever
  // seoDescription was empty — same fix as api/bot-render.js.
  const desc = pick(project, 'seoDescription', 'seoDescriptionAr')
    || blocksToText(pick(project, 'aboutBlocks', 'aboutBlocksAr')) || (project.about && project.about[0])
    || project.tagline || '';
  if (metaDesc && desc) metaDesc.setAttribute('content', desc.length > 160 ? desc.slice(0, 157) + '…' : desc);
  // canonical/hreflang are handled generically (and language-aware) by
  // i18n.js's injectSeoLinks() — it self-references the current URL, which
  // is only correct when the visitor is already on this project's own
  // preferred slug for the current language. A project with a distinct
  // Arabic slug is ALSO reachable through the other language's slug (see
  // setCrossLangSlug()'s own comment for the full story), so ownSlug is
  // passed here too, not just the other language's — it silently corrects
  // the address bar and every tag if the visitor landed on the wrong one.
  if (window.i18n && window.i18n.setCrossLangSlug && (project.slugAr && project.slugAr !== project.id)) {
    window.i18n.setCrossLangSlug(isAr() ? project.slugAr : project.id, isAr() ? project.id : project.slugAr);
  }
  if (window.i18n && window.i18n.setNoEnglish && project.publishedEn === false) window.i18n.setNoEnglish('/projects.html');

  // a project is a thing for sale, not an article — Product+Offer, not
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
  const projTitle = customTitle || pick(project, 'name', 'nameAr') || project.name;
  const productEntity = {
    '@type': 'Product',
    name: projTitle,
    description: desc || undefined,
    image: project.cover ? UL(project.cover) : undefined,
    url: location.href,
    brand: developerBrand(),
    // only with a real price: an Offer without one is incomplete markup
    offers: project.priceValue > 0 ? {
      '@type': 'Offer', url: location.href, priceCurrency: 'EGP',
      price: project.priceValue,
      availability: 'https://schema.org/' + (project.status === 'Off-plan' ? 'PreOrder' : 'InStock'),
      seller: orgRef
    } : undefined
  };
  const graph = [orgEntity, productEntity];
  // Article only when there's real long-form content, not a thin one-liner
  // - a thin/duplicate Article entity is worse than none. Checked against
  // an absolute length, not against desc: when seoDescription is empty,
  // desc itself falls back to this exact same blocksToText() call, so
  // comparing the two would always be a no-op tie.
  const articleBody = blocksToText(pick(project, 'aboutBlocks', 'aboutBlocksAr'));
  if (articleBody.length > 300) {
    graph.push({
      '@type': 'Article',
      headline: projTitle, description: desc || undefined,
      image: project.cover ? UL(project.cover) : undefined,
      articleBody, author: orgRef, publisher: orgRef,
      mainEntityOfPage: { '@type': 'WebPage', '@id': location.href }
    });
  }
  const SH = window.SchemaHelpers;
  if (SH) {
    const pageUrl = SH.SITE + location.pathname;
    graph.push(SH.breadcrumbNode('project', isAr(), pick(project, 'name', 'nameAr') || project.name, pageUrl, projectCity()));
    const faq = SH.faqNode(SH.pageFaq(isAr() ? project.faqsAr : project.faqs, pick(project, 'aboutBlocks', 'aboutBlocksAr')), pageUrl);
    if (faq) graph.push(faq);
  }

  // typed FAQs, shown click-to-open between the content and "More Projects".
  // Each language shows only its own list — never the other language's.
  const faqPairs = SH ? SH.normalizeFaqs(isAr() ? project.faqsAr : project.faqs) : [];
  const faqSection = document.getElementById('faqSection');
  if (faqSection) {
    document.getElementById('faqList').innerHTML = SH ? SH.faqItemsHtml(faqPairs) : '';
    faqSection.hidden = !faqPairs.length;
  }
  injectJsonLd({ '@context': 'https://schema.org', '@graph': graph });

  renderProgress(project);

  const heroImg = document.getElementById('heroImg');
  if (heroImg._tid) clearInterval(heroImg._tid);
  const heroImgs = projectImages(project);
  heroImg.innerHTML = heroImgs.map((g, n) =>
    `<div class="pg-slide${n === 0 ? ' active' : ''}" style="background-image:url('${U(g, window.screenWidth(960, 1600))}')"></div>`).join('');

  const displayName = pick(project, 'name', 'nameAr') || project.name;
  document.getElementById('projName').textContent = displayName;
  document.getElementById('crumbName').textContent = displayName;
  document.getElementById('projLoc').innerHTML = `${pinSVG}${window.biText(project.location || '')}`;
  document.getElementById('tagline').textContent = project.tagline || '';
  document.getElementById('badges').innerHTML = `
    <span class="dbadge dark">${project.category ? t(project.category) : ''}</span>
    <span class="dbadge">${project.status ? t(project.status) : ''}</span>
    <span class="dbadge">${project.year || ''}</span>`;

  document.getElementById('about').innerHTML = window.renderBlocks(pick(project, 'aboutBlocks', 'aboutBlocksAr'));
  document.getElementById('amenities').innerHTML = (project.amenities || []).map(a =>
    `<div class="amenity"><span class="ic">${checkSVG}</span>${a}</div>`).join('');

  const st = project.stats || {};
  const priceEl = document.getElementById('price');
  if (st.price) { priceEl.innerHTML = `<small>${t('Starting from')}</small>${window.formatPrice ? window.formatPrice(st.price) : st.price}`; priceEl.hidden = false; }
  else { priceEl.hidden = true; }

  const sidebarContact = document.getElementById('sidebarContact');
  if (sidebarContact && window.cardContact) {
    sidebarContact.innerHTML = window.cardContact.markup(displayName, { inline: true });
    window.cardContact.wire(sidebarContact);
  }
  if (window.waFab) window.waFab.setMessage(`${t("Hi! I'm interested in")} ${displayName} — ${t('could you share more details?')}`);

  const facts = [
    ['Status', project.status ? t(project.status) : ''],
    ['Handover', st.handover],
    ['Units', st.units],
    ['Floors', st.floors],
    ['Unit size', st.area],
    ['City', projectCity() ? `<a class="dev-link" href="${projectCity().href}">${esc(projectCity().name)}</a>` : project.city],
    ['Location', window.biText(project.location || '')],
  ];
  document.getElementById('factList').innerHTML = facts
    .filter(([, v]) => v)
    .map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${v}</dd></div>`).join('');
  showCityCrumb(projectCity());
  document.getElementById('devName').textContent = project.developer || '';
  if (window.linkDeveloper) window.linkDeveloper(document.getElementById('devName'), project.developerId, project.developer, '');
  const devAv = document.getElementById('devAv');
  if (project.developerLogo) {
    devAv.innerHTML = `<img src="${U(project.developerLogo, 80)}" alt="${project.developer || ''}" width="80" height="80">`;
    devAv.classList.add('has-logo');
  } else {
    devAv.textContent = (project.developer || '·').charAt(0);
    devAv.classList.remove('has-logo');
  }

  const brochureBtn = document.getElementById('brochureBtn');
  if (project.brochurePdf) { brochureBtn.href = project.brochurePdf; brochureBtn.hidden = false; }
  else { brochureBtn.hidden = true; }

  const consultants = (project.consultants || []).filter(c => c && (c.name || c.logo));
  const consultantsWrap = document.getElementById('consultants');
  if (consultants.length) {
    document.getElementById('consultantsList').innerHTML = consultants.map(c => `
      <li>${c.logo ? `<img src="${U(c.logo, 100)}" alt="" width="100" height="100" loading="lazy">` : ''}<span>${esc(c.name || '')}</span></li>`).join('');
    consultantsWrap.hidden = false;
  } else {
    consultantsWrap.hidden = true;
  }

  const galleryEl = document.getElementById('gallery');
  galleryEl.innerHTML = (project.gallery || []).map((g, i) =>
    `<figure data-idx="${i}"><img src="${U(g, 800)}"${window.imgSet(g, window.SIZES.card)} alt="${esc(displayName)} photo ${i + 1}" width="800" height="600" loading="lazy" /></figure>`).join('');

  cycleGalleries('#detailHero', '.detail-hero', 7000);
  window.scrollTo(0, 0);
}

// the three sections below need the full projects/units lists (to find
// "related", "same developer", "assigned to this project"), which are
// fetched in the background AFTER populate() already showed the project
// itself — see the boot IIFE. Kept separate so the primary content never
// waits on a full-table fetch just to paint.
function populateRelatedSections() {
  renderProjectUnits();
  renderRelated();
  renderDeveloperPicks();
  // signals to the headless-render prerender step (api/prerender.js) that
  // the async Supabase fetches + DOM population above have actually finished
  document.body.setAttribute('data-prerendered-ready', '1');
}

/* ---- project progress timeline (admin-managed checkpoints, newest first) ---- */
let progressItems = [];
function fmtProgressDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString(isAr() ? 'ar' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}
function renderProgress(p) {
  const sec = document.getElementById('progressSection');
  if (!sec) return;
  progressItems = (p.timeline || []).filter(cp => cp && (cp.title || cp.title_ar));
  sec.hidden = !progressItems.length;
  if (!progressItems.length) return;
  const rows = progressItems.map((cp, i) => ({ cp, i })).reverse();   // newest first
  document.getElementById('progressLine').innerHTML = rows.map(({ cp, i }, n) => {
    const title = pick(cp, 'title', 'title_ar') || '';
    const status = pick(cp, 'status', 'status_ar') || '';
    const desc = pick(cp, 'desc', 'desc_ar') || '';
    const when = fmtProgressDate(cp.date);
    const photos = (cp.photos || []).filter(Boolean);
    return `<li class="pr-item${n === 0 ? ' is-latest' : ''}">
      <span class="pr-dot" aria-hidden="true"></span>
      <div class="pr-card">
        <div class="pr-meta">
          ${n === 0 ? `<span class="pr-badge">${esc(t('Latest update'))}</span>` : ''}
          ${status ? `<span class="pr-status">${esc(status)}</span>` : ''}
          ${when ? `<time datetime="${esc(cp.date)}">${esc(when)}</time>` : ''}
        </div>
        <h3>${esc(title)}</h3>
        ${desc ? `<p>${esc(desc).replace(/\n/g, '<br>')}</p>` : ''}
        ${photos.length ? `<div class="pr-photos">${photos.map((ph, j) =>
          `<button type="button" class="pr-photo" data-cp="${i}" data-ph="${j}" aria-label="${esc(title)} — ${esc(t('photo'))} ${j + 1}"><img src="${U(ph, 600)}" alt="${esc(title)} — ${esc(t('photo'))} ${j + 1}" width="300" height="225" loading="lazy"></button>`).join('')}</div>` : ''}
      </div>
    </li>`;
  }).join('');
  const follow = document.getElementById('progressFollowBtn');
  follow.onclick = () => { if (window.followWidget) window.followWidget.open({ preselect: p.dbId }); };
}

/* ---- lightbox ---- */
const lb = document.getElementById('lightbox');
const lbImg = document.getElementById('lbImg');
const lbCount = document.getElementById('lbCount');
let lbIndex = 0;
let lbSet = null;   // photos of one progress checkpoint; null = the project's own gallery
function gallery() { return lbSet || (project && project.gallery) || []; }
function openLb(i, set) {
  if (set !== undefined) lbSet = set;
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
  if (fig) openLb(+fig.dataset.idx, null);
});
document.getElementById('progressLine').addEventListener('click', e => {
  const b = e.target.closest('.pr-photo');
  if (!b) return;
  const cp = progressItems[+b.dataset.cp];
  if (cp) openLb(+b.dataset.ph, (cp.photos || []).filter(Boolean));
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

/* ---- related projects ---- */
function projectCardHTML(p) {
  const imgs = projectImages(p);
  const slides = imgs.map((g, n) =>
    `<div class="pg-slide${n === 0 ? ' active' : ''}" data-bg="${U(g, window.screenWidth(640, 960))}"></div>`).join('');
  const dots = imgs.length > 1
    ? `<div class="pg-dots">${imgs.map((_, n) => `<i class="${n === 0 ? 'on' : ''}"></i>`).join('')}</div>` : '';
  const devLogo = p.developerLogo
    ? `<span class="pcard-dev-logo"><img loading="lazy" src="${U(p.developerLogo, 100)}" alt="${p.developer || ''}" title="${p.developer || ''}" width="100" height="100"></span>` : '';
  return `
  <a class="pcard" href="${window.buildUrl('project', p)}">
    <div class="pcard-img" data-gallery>
      ${slides}<div class="pg-shade"></div>
      <span class="pcard-status ${statusClass(p.status)}"><i></i>${p.status ? t(p.status) : ''}</span>
      <span class="pcard-cat">${p.category ? t(p.category) : ''}</span>
      ${devLogo}
      ${dots}${window.cardContact ? window.cardContact.markup(pick(p, 'name', 'nameAr')) : ''}
    </div>
    <div class="pcard-body">
      <h3>${pick(p, 'name', 'nameAr')}</h3>
      <p class="pcard-loc">${pinSVG}${p.location || ''}</p>
      <p class="pcard-tag">${p.tagline || ''}</p>
      <div class="pcard-foot"><span class="pcard-price">${window.formatPrice ? window.formatPrice((p.stats || {}).price) : ((p.stats || {}).price || '')}</span><span class="arrow">${arrowSVG}</span></div>
    </div>
  </a>`;
}

function renderRelated() {
  const grid = document.getElementById('related');
  grid.querySelectorAll('[data-gallery]').forEach(b => { if (b._tid) clearInterval(b._tid); });
  const related = ALL
    .filter(p => p.id !== project.id)
    .sort((a, b) => (b.city === project.city) - (a.city === project.city) || (b.category === project.category) - (a.category === project.category))
    .slice(0, 3);
  grid.innerHTML = related.map(projectCardHTML).join('');
  cycleGalleries('#related', '.pcard', 4000);
  if (window.cardContact) window.cardContact.wire(grid);
}

/* ---- more from the same developer (other projects + units) ---- */
function unitCardHTML(u) {
  const imgs = (u.gallery || []).filter(Boolean).slice(0, 6);
  const cover = imgs.length ? imgs : [u.cover].filter(Boolean);
  const slides = cover.map((g, n) =>
    `<div class="pg-slide${n === 0 ? ' active' : ''}" data-bg="${U(g, window.screenWidth(640, 960))}"></div>`).join('');
  const dots = cover.length > 1
    ? `<div class="pg-dots">${cover.map((_, n) => `<i class="${n === 0 ? 'on' : ''}"></i>`).join('')}</div>` : '';
  return `
  <a class="pcard" href="${window.buildUrl('unit', u)}">
    <div class="pcard-img" data-gallery>
      ${slides}<div class="pg-shade"></div>
      <span class="pcard-cat">${u.type ? t(u.type) : ''}</span>
      ${dots}${window.cardContact ? window.cardContact.markup(pick(u, 'name', 'nameAr')) : ''}
    </div>
    <div class="pcard-body">
      <h3>${pick(u, 'name', 'nameAr')}</h3>
      <p class="pcard-loc">${pinSVG}${window.biText(u.location || '')}</p>
      <div class="pcard-foot"><span class="pcard-price">${window.formatPrice ? window.formatPrice(u.price) : (u.price || '')}</span><span class="arrow">${arrowSVG}</span></div>
    </div>
  </a>`;
}

// true when both sides resolve to the same developer — prefers the linked
// developer_id (exact, immune to spelling/casing) and only falls back to a
// plain name match for any legacy row that predates the linked-developer
// migration and hasn't been assigned one yet
function sameDeveloper(a, b) {
  if (!a || !b) return false;
  if (a.developerId && b.developerId) return a.developerId === b.developerId;
  return !!a.developer && a.developer === b.developer;
}

// units directly assigned to THIS project via the unit's own "Linked
// project" picker in the admin — distinct from renderDeveloperPicks()
// below, which matches by developer, not by direct project assignment.
// Shown as a single-column, auto-advancing carousel (one unit at a time,
// left/right arrows) right under the hero — same interaction pattern as
// the homepage testimonials carousel (script.js's renderTestimonials()).
function renderProjectUnits() {
  const section = document.getElementById('projectUnitsSection');
  const track = document.getElementById('projectUnits');
  const nav = document.getElementById('projectUnitsNav');
  if (!section || !track) return;

  const units = ALL_UNITS.filter(u => u.projectId === project.dbId);
  if (!units.length) { section.hidden = true; return; }
  section.hidden = false;

  const total = units.length;
  let i = 0;
  const idxEl = document.getElementById('projectUnitsIndex');
  const pagesEl = document.getElementById('projectUnitsPages');
  if (pagesEl) pagesEl.textContent = String(total).padStart(2, '0');

  const paint = (n) => {
    track.querySelectorAll('[data-gallery]').forEach(b => { if (b._tid) clearInterval(b._tid); });
    track.innerHTML = unitCardHTML(units[n]);
    void track.offsetWidth; // reflow so the fade-in transition replays
    track.classList.add('in');
    if (idxEl) idxEl.textContent = String(n + 1).padStart(2, '0');
    cycleGalleries('#projectUnits', '.pcard', 4000);
    if (window.cardContact) window.cardContact.wire(track);
  };

  function show(n) {
    const next = (n + total) % total;
    if (next === i && track.children.length) return;
    i = next;
    track.classList.remove('in');
    setTimeout(() => paint(i), 280);
  }

  paint(0);

  if (total < 2) { if (nav) nav.hidden = true; return; }
  if (nav) nav.hidden = false;

  let timer = setInterval(() => show(i + 1), 5200);
  const reset = () => { clearInterval(timer); timer = setInterval(() => show(i + 1), 5200); };
  document.getElementById('projectUnitsNext')?.addEventListener('click', () => { show(i + 1); reset(); });
  document.getElementById('projectUnitsPrev')?.addEventListener('click', () => { show(i - 1); reset(); });
  section.addEventListener('mouseenter', () => clearInterval(timer));
  section.addEventListener('mouseleave', reset);
}

function renderDeveloperPicks() {
  const section = document.getElementById('devPicksSection');
  const grid = document.getElementById('devPicks');
  if (!section || !grid) return;
  if (!project.developerId && !project.developer) { section.hidden = true; return; }

  const devProjects = ALL.filter(p => p.id !== project.id && sameDeveloper(p, project));
  const devUnits = ALL_UNITS.filter(u => {
    if (sameDeveloper(u, project)) return true;
    const linked = u.projectId ? ALL.find(p => p.dbId === u.projectId) : null;
    return sameDeveloper(linked, project);
  });
  if (!devProjects.length && !devUnits.length) { section.hidden = true; return; }

  section.hidden = false;
  document.getElementById('devPicksTitle').textContent = `${t('More from')} ${project.developer}`;
  if (window.linkDeveloper) window.linkDeveloper(document.getElementById('devPicksTitle'), project.developerId, project.developer, `${t('More from')} `);
  grid.querySelectorAll('[data-gallery]').forEach(b => { if (b._tid) clearInterval(b._tid); });
  grid.innerHTML = devProjects.map(projectCardHTML).join('') + devUnits.map(unitCardHTML).join('');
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

function showNotFound() {
  document.title = `${t('Project not found')} — Aqar Factory`;
  const meta = document.createElement('meta');
  meta.name = 'robots';
  meta.content = 'noindex';
  document.head.appendChild(meta);
  document.getElementById('projName').textContent = t('Project not found');
  const layout = document.querySelector('.detail-layout');
  if (layout) layout.style.display = 'none';
  const related = document.querySelector('.related');
  if (related) related.style.display = 'none';
}

let COMPANY = {};
let CITIES = [];
// the link to this project's city page, in the page's language
const projectCity = () => {
  const SH = window.SchemaHelpers;
  return SH && SH.pageCity ? SH.cityLink(SH.pageCity(project, null, CITIES), isAr(), (s) => (window.t ? window.t(s) : s)) : null;
};
function showCityCrumb(city) {
  if (!city) return;
  const link = document.querySelector('.breadcrumb a:nth-of-type(2)');
  if (!link) return;
  link.id = 'crumbCity'; link.href = city.href; link.textContent = city.name;
  link.removeAttribute('data-i18n');
}

/* ---- boot ----
   fetch just the one project by slug first (fast, indexed) so the page can
   paint real content immediately, instead of waiting on every published
   project + unit in the database just to find one row by scanning in JS.
   The full lists are only needed for the "related"/"same developer"/
   "assigned units" sections further down the page, so those load in the
   background afterward. */
(async function () {
  try {
    const [proj, company, cities] = await Promise.all([
      window.store.getProjectBySlug ? window.store.getProjectBySlug(id) : null,
      window.store.getCompany ? window.store.getCompany() : {},
      window.store.getCities ? window.store.getCities().catch(() => []) : []
    ]);
    project = proj;
    CITIES = cities || [];
    COMPANY = company || {};
  } catch (e) { project = null; }

  // an unmatched ?id= (deleted/renamed/mistyped) must NOT silently render a
  // different, unrelated project under the wrong URL — that's exactly the
  // kind of "wrong content at this URL" signal that confuses Google's
  // indexing, on top of just being wrong for real visitors
  if (!project) {
    // last-resort fallback for the no-backend-configured demo data path,
    // which getProjectBySlug already checks — but if store.js itself is an
    // older/missing build without getProjectBySlug, fall back to the same
    // full-list search this page used before
    const list = window.PROJECTS || [];
    project = list.find(p => p.id === id || (p.slugAr && p.slugAr === id)) || null;
  }
  if (!project) { showNotFound(); return; }
  populate();

  try {
    const [projects, units] = await Promise.all([
      window.store.getProjects(),
      window.store.getUnits ? window.store.getUnits() : []
    ]);
    ALL = projects;
    ALL_UNITS = units || [];
  } catch (e) { ALL = window.PROJECTS || []; }
  if (!ALL || !ALL.length) ALL = window.PROJECTS || [];
  populateRelatedSections();
})();
