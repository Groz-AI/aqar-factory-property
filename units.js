/* ============================================================
   AQAR FACTORY — Units listing: search · type · city · sort
   ============================================================ */
let P = [];
const grid = document.getElementById('unitsGrid');
const emptyState = document.getElementById('emptyState');
const resCount = document.getElementById('resCount');
const typeChips = document.getElementById('typeChips');
const citySelect = document.getElementById('citySelect');
const sortSelect = document.getElementById('sortSelect');
const searchInput = document.getElementById('searchInput');
const searchClear = document.getElementById('searchClear');
const resetBtn = document.getElementById('resetBtn');

const pinSVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11Z" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="10" r="2.4" stroke="currentColor" stroke-width="1.5"/></svg>`;
const arrowSVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M7 17 17 7M9 7h8v8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/* ---------- animated cover: cross-fades through the unit's own gallery ---------- */
function unitImages(u) {
  const imgs = (u.gallery || []).filter(Boolean);
  return imgs.length ? imgs.slice(0, 6) : [u.cover].filter(Boolean);
}
// a card's slideshow only runs while the card is near the screen: ~100 cards flipping photos in
// parallel kept the browser restyling and repainting the whole page even when nobody could see them
let galleryIO = null;
function galleryVisibility() {
  if (!galleryIO && 'IntersectionObserver' in window) {
    galleryIO = new IntersectionObserver(es => es.forEach(e => {
      const b = e.target;
      if (e.isIntersecting) { if (b._start) b._start(); } else if (b._stop) b._stop();
    }), { rootMargin: '150px 0px' });
  }
  return galleryIO;
}
function cycleGalleries(scopeSel, hoverSel, baseInterval) {
  document.querySelectorAll(scopeSel + ' [data-gallery]').forEach((box, idx) => {
    const slides = box.querySelectorAll('.pg-slide');
    const dots = box.querySelectorAll('.pg-dots i');
    if (slides.length < 2 || box._cycling) return;   // already running (cards are added in batches)
    box._cycling = true;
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
    const stop = () => { if (box._tid) { clearInterval(box._tid); box._tid = 0; } };
    const io = galleryVisibility();
    if (io) { box._start = () => run(baseInterval + idx * 350); box._stop = stop; io.observe(box); }
    else run(baseInterval + idx * 350);
    const host = box.closest(hoverSel);
    if (host) {
      host.addEventListener('mouseenter', () => { advance(); run(1800); });
      host.addEventListener('mouseleave', () => { run(baseInterval + idx * 350); });
    }
  });
}

let state = { type: 'all', city: 'all', q: '', sort: 'featured' };

/* build type chips + city dropdown from the loaded dataset */
function buildFacets() {
  const types = ['all', ...new Set(P.map(u => u.type).filter(Boolean))];
  typeChips.innerHTML = types.map((ty, i) =>
    `<button class="chip ${i === 0 ? 'active' : ''}" data-type="${ty}">${ty === 'all' ? t('All') : t(ty)}</button>`
  ).join('');
  const cities = [...new Set(P.map(u => u.cityName).filter(Boolean))].sort();
  citySelect.insertAdjacentHTML('beforeend',
    cities.map(c => `<option value="${c}">${window.cityText(c)}</option>`).join(''));
}

const isAr = () => !!(window.i18n && window.i18n.lang === 'ar');
function pick(u, key, arKey) {
  if (isAr()) {
    const v = u[arKey];
    if (v) return window.biText(v);
  }
  return window.biText(u[key]);
}

function cardHTML(u) {
  const imgs = unitImages(u);
  // the first slide is a real <img> with alt text (so image search can index
  // the card's photo); the other slides stay lazy backgrounds, loaded as the
  // cross-fade reaches them
  const altName = String(pick(u, 'name', 'nameAr') || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slides = imgs.map((g, n) => n === 0
    ? `<img class="pg-slide active" src="${U(g, 800)}"${window.imgSet(g, window.SIZES.card)} alt="${altName}" width="800" height="600" loading="lazy" decoding="async">`
    : `<div class="pg-slide" data-bg="${U(g, window.screenWidth(640, 960))}"></div>`).join('');
  const dots = imgs.length > 1
    ? `<div class="pg-dots">${imgs.map((_, n) => `<i class="${n === 0 ? 'on' : ''}"></i>`).join('')}</div>` : '';
  return `
  <a class="pcard" href="${window.buildUrl('unit', u)}">
    <div class="pcard-img" data-gallery>
      ${slides}<div class="pg-shade"></div>
      ${u.badge ? `<span class="pcard-status for-sale"><i></i>${t(u.badge)}</span>` : ''}
      <span class="pcard-cat">${u.type ? t(u.type) : ''}</span>
      ${dots}${window.cardContact ? window.cardContact.markup(pick(u, 'name', 'nameAr')) : ''}
    </div>
    <div class="pcard-body">
      <h3>${pick(u, 'name', 'nameAr') || ''}</h3>
      <p class="pcard-loc">${pinSVG}${window.biText(u.location || '')}</p>
      <p class="pcard-tag">${[u.beds ? `${u.beds} ${t('Beds')}` : '', u.baths ? `${u.baths} ${t('Baths')}` : '', u.area || ''].filter(Boolean).join(' · ')}</p>
      <div class="pcard-foot">
        <span class="pcard-price">${window.formatPrice ? window.formatPrice(u.price) : (u.price || '')}</span>
        <span class="arrow">${arrowSVG}</span>
      </div>
    </div>
  </a>`;
}

/* ---------- filtering + sorting ---------- */
/* spelling-insensitive text for searching: case, Arabic diacritics and the usual letter variants
   (ا أ إ آ / ى ي / ة ه) are ignored; a unit is also found by the name of its developer */
const norm = (s) => String(s == null ? '' : s).toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\s\-_.,&()/]+/g, ' ').trim();
let devById = {};
function searchText(u) {
  if (u._hay === undefined) {
    const d = devById[u.developerId] || devById[u.projectDeveloperId] || {};
    u._hay = norm([u.name, u.nameAr, u.type, u.location, u.cityName, u.developer, u.projectDeveloper, d.name, d.name_ar].join(' '));
  }
  return u._hay;
}
function getFiltered() {
  const words = norm(state.q).split(' ').filter(Boolean);
  let list = P.filter(u =>
    (state.type === 'all' || u.type === state.type) &&
    (state.city === 'all' || u.cityName === state.city) &&
    (!words.length || words.every(w => searchText(u).includes(w)))
  );
  const byNum = (key, dir) => (a, b) => dir * ((Number(a[key]) || 0) - (Number(b[key]) || 0));
  switch (state.sort) {
    case 'price-desc': list.sort(byNum('priceValue', -1)); break;
    case 'price-asc':  list.sort(byNum('priceValue', 1)); break;
    case 'area-desc':  list.sort(byNum('areaValue', -1)); break;
    case 'area-asc':   list.sort(byNum('areaValue', 1)); break;
    case 'name-asc':   list.sort((a, b) => (pick(a, 'name', 'nameAr') || '').localeCompare(pick(b, 'name', 'nameAr') || '')); break;
  }
  return list;
}

/* cards are drawn in batches as the visitor scrolls (same approach as projects.js) */
const BATCH = 24;
let shown = 0, curList = [], moreObs = null, sentinel = null;
/* api/preload.js sends the first BATCH units whole and the rest with only a few facts
   (filters, counts, sort need nothing more); the complete list loads right after
   first paint. Until it arrives only the first batch is drawn and filter / search /
   sort wait for it. */
let fullDone = true, fullP = null;
function whenFull(fn) { if (fullDone) fn(); else fullP.then(fn); }
function appendBatch() {
  if (!fullDone && shown >= BATCH) return;   // later cards need the complete rows
  const next = curList.slice(shown, shown + BATCH);
  if (!next.length) { watchMore(); return; }   // empty result: drop the old scroll trigger
  grid.insertAdjacentHTML('beforeend', next.map(cardHTML).join(''));
  const kids = grid.children;
  next.forEach((_, i) => { if (kids[shown + i]) kids[shown + i].style.animationDelay = `${i * 50}ms`; });
  shown += next.length;
  cycleGalleries('#unitsGrid', '.pcard', 4000);
  if (window.cardContact) window.cardContact.wire(grid);
  watchMore();
}
function watchMore() {
  if (moreObs) moreObs.disconnect();
  if (shown >= curList.length) { if (sentinel) sentinel.remove(); sentinel = null; return; }
  if (!('IntersectionObserver' in window)) { appendBatch(); return; }
  if (!sentinel) { sentinel = document.createElement('div'); sentinel.style.height = '1px'; grid.after(sentinel); }
  if (!moreObs) moreObs = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) appendBatch(); }, { rootMargin: '900px 0px' });
  moreObs.observe(sentinel);
}

function render() {
  const list = getFiltered();
  grid.querySelectorAll('[data-gallery]').forEach(b => { if (b._tid) clearInterval(b._tid); });
  curList = list; shown = 0;
  grid.innerHTML = '';
  appendBatch();
  resCount.textContent = list.length;
  emptyState.hidden = list.length !== 0;
  resetBtn.hidden = !(state.type !== 'all' || state.city !== 'all' || state.q || state.sort !== 'featured');
  searchClear.hidden = !state.q;
}

/* ---------- events ---------- */
typeChips.addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  typeChips.querySelector('.active')?.classList.remove('active');
  chip.classList.add('active');
  state.type = chip.dataset.type;
  whenFull(render);
});
citySelect.addEventListener('change', () => { state.city = citySelect.value; whenFull(render); });
sortSelect.addEventListener('change', () => { state.sort = sortSelect.value; whenFull(render); });

let searchT;
searchInput.addEventListener('input', () => {
  clearTimeout(searchT);
  searchT = setTimeout(() => { state.q = searchInput.value; whenFull(render); }, 160);
});
searchClear.addEventListener('click', () => { searchInput.value = ''; state.q = ''; whenFull(render); searchInput.focus(); });

function resetAll() {
  state = { ...state, type: 'all', city: 'all', q: '', sort: 'featured' };
  typeChips.querySelector('.active')?.classList.remove('active');
  typeChips.querySelector('[data-type="all"]').classList.add('active');
  citySelect.value = 'all';
  sortSelect.value = 'featured';
  searchInput.value = '';
  whenFull(render);
}
resetBtn.addEventListener('click', resetAll);
document.getElementById('emptyReset').addEventListener('click', resetAll);

/* apply ?city=&type= handed off from another page, if present */
function applyURLParams() {
  const params = new URLSearchParams(location.search);
  const city = params.get('city');
  const type = params.get('type');
  if (city && [...citySelect.options].some(o => o.value === city)) {
    state.city = city;
    citySelect.value = city;
  }
  if (type) {
    const chip = typeChips.querySelector(`[data-type="${CSS.escape(type)}"]`);
    if (chip) {
      state.type = type;
      typeChips.querySelector('.active')?.classList.remove('active');
      chip.classList.add('active');
    }
  }
}

/* ---------- boot: load units (+ their resolved city name) from the data layer ---------- */
(async function () {
  // partial first HTML (see appendBatch); a page that starts already filtered
  // (?city= / ?type=) needs the complete rows for its first paint
  const quick = !!(window.__PRELOAD_PARTIAL && window.__PRELOAD_PARTIAL.units) && !/[?&](city|type)=/.test(location.search);
  let withCity = (rows) => rows;
  try {
    const [units, projects, cities, devs] = await Promise.all([
      window.store.getUnits ? window.store.getUnits(quick ? { quick: true } : undefined) : [],
      window.store.getProjects ? window.store.getProjects({ quick: true }) : [],
      window.store.getCities ? window.store.getCities() : [],
      window.store.getDevelopers ? window.store.getDevelopers() : [],
      window.store.getCategories ? window.store.getCategories() : null
    ]);
    devById = {};
    (devs || []).forEach(d => { devById[d.id] = d; });
    const projectsByDbId = {};
    (projects || []).forEach(pr => { if (pr.dbId) projectsByDbId[pr.dbId] = pr; });
    const cityById = {};
    window.registerCities(cities);
    (cities || []).forEach(c => { cityById[c.id] = c; });

    withCity = (rows) => (rows || []).map(u => {
      const linkedProject = u.projectId ? projectsByDbId[u.projectId] : null;
      const cityId = linkedProject ? linkedProject.cityId : u.cityId;
      const cityRow = cityId ? cityById[cityId] : null;
      return Object.assign({}, u, { cityName: (linkedProject && linkedProject.city) || (cityRow && cityRow.name) || '',
        projectDeveloperId: linkedProject ? linkedProject.developerId : null, projectDeveloper: linkedProject ? linkedProject.developer : '' });
    });
    P = withCity(units);
  } catch (e) { P = []; }
  if (quick && P.length) {
    fullDone = false;
    fullP = Promise.resolve(window.store.getUnits()).then(full => {
      if (Array.isArray(full) && full.length) {
        // keep the order of the first paint so the next batches continue where it stopped
        const byId = new Map(withCity(full).map(r => [r.id, r]));
        const seen = new Set(P.map(r => r.id));
        P = P.map(r => byId.get(r.id) || r).concat([...byId.values()].filter(r => !seen.has(r.id)));
      }
    }).catch(() => {}).then(() => { fullDone = true; curList = getFiltered(); watchMore(); });
  }
  buildFacets();
  applyURLParams();
  render();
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
