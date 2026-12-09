/* ============================================================
   REALTEEK — interactions
   Renders from the data layer (window.store): live Supabase data
   when configured, otherwise the bundled FALLBACK content.
   ============================================================ */

/* ---------- image helper ---------- */
/* city / developer landing page address (falls back to the old filter link) */
function landingHref(kind, ent) {
  const S = window.SchemaHelpers;
  const name = ent && ent.name;
  const slug = S && S.entityUrlSlug ? S.entityUrlSlug(ent) : '';
  const pre = window.i18n && window.i18n.lang === 'ar' ? '/ar' : '';
  return slug ? `${pre}/${kind}/${encodeURIComponent(slug)}` : `projects.html?${kind}=${encodeURIComponent(name)}`;
}

// R2 photos are shown resized (window.U in data.js sends them through /api/img)
const IMG = (ref, w = 800) => window.U ? window.U(ref, w) :
  !ref ? '' :
  /^https?:\/\//.test(ref) ? ref :
  `https://images.unsplash.com/photo-${ref}?auto=format&fit=crop&w=${w}&q=80`;

const escHTML = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const emLast = (s) => {
  const w = String(s || '').trim().split(/\s+/);
  if (w.length < 2) return `<em>${s || ''}</em>`;
  const last = w.pop();
  return `${w.join(' ')} <em>${last}</em>`;
};

let allProjects = [];
let allUnits = [];
let fullListsReady = Promise.resolve(); // resolves once allProjects / allUnits hold complete rows

const isAr = () => !!(window.i18n && window.i18n.lang === 'ar');
function pick(o, key, arKey) {
  if (isAr()) {
    const v = o[arKey];
    if (v) return window.biText(v);
  }
  return window.biText(o[key]);
}

/* ---------- custom dropdown (replaces native <select> so the open list can
   actually be styled — browsers render native option popups unstyleable) ---------- */
function initCustomSelect(root) {
  if (!root) return null;
  const btn = root.querySelector('.csel-btn');
  const label = root.querySelector('.csel-label');
  const list = root.querySelector('.csel-list');
  const escHTML = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Move the list to <body>. The search bar uses backdrop-filter for its
  // frosted-glass look, and per spec backdrop-filter (like filter/transform)
  // creates a new containing block for position:fixed descendants — so left
  // in place, "fixed" here would silently position relative to the search
  // bar instead of the viewport. Reparenting avoids that entirely.
  document.body.appendChild(list);

  // Flips upward and clamps height to whichever side of the button has more
  // room, so the list never renders past the viewport edge.
  function position() {
    const r = btn.getBoundingClientRect();
    const margin = 10;
    const spaceBelow = window.innerHeight - r.bottom - margin;
    const spaceAbove = r.top - margin;
    const openUp = spaceBelow < 160 && spaceAbove > spaceBelow;

    list.style.position = 'fixed';
    list.style.left = r.left + 'px';
    list.style.width = Math.max(r.width, 220) + 'px';
    if (openUp) {
      list.style.top = '';
      list.style.bottom = (window.innerHeight - r.top + margin) + 'px';
      list.style.maxHeight = Math.max(120, Math.min(280, spaceAbove)) + 'px';
    } else {
      list.style.bottom = '';
      list.style.top = (r.bottom + margin) + 'px';
      list.style.maxHeight = Math.max(120, Math.min(280, spaceBelow)) + 'px';
    }
  }
  function close() {
    list.hidden = true;
    root.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
  }
  function open() {
    document.querySelectorAll('.csel.open').forEach(o => { if (o !== root) o.querySelector('.csel-btn')?.click(); });
    position();
    list.hidden = false;
    root.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
  }
  function select(li) {
    list.querySelector('.active')?.classList.remove('active');
    list.querySelectorAll('li').forEach(o => o.setAttribute('aria-selected', 'false'));
    li.classList.add('active');
    li.setAttribute('aria-selected', 'true');
    label.textContent = li.textContent;
    root.dataset.value = li.dataset.value || '';
    root.dispatchEvent(new CustomEvent('change'));
  }

  btn.addEventListener('click', e => {
    e.stopPropagation();
    list.hidden ? open() : close();
  });
  list.addEventListener('click', e => {
    const li = e.target.closest('li');
    if (!li) return;
    select(li);
    close();
  });
  // the list lives at <body> level now (see above), not inside root, so an
  // "outside click" check has to test both
  document.addEventListener('click', e => { if (!root.contains(e.target) && !list.contains(e.target)) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  // reposition (not close) on scroll — a fixed-position list won't track the
  // button under it otherwise. This also matters because focusing/clicking
  // the trigger button can itself cause a native scroll-into-view, which
  // would otherwise close the dropdown the instant it opens.
  window.addEventListener('scroll', () => { if (!list.hidden) position(); }, { passive: true, capture: true });
  window.addEventListener('resize', () => { if (!list.hidden) position(); });

  return {
    setOptions(options) {
      list.innerHTML = options.map((o, i) =>
        `<li role="option" data-value="${escHTML(o.value)}" aria-selected="${i === 0 ? 'true' : 'false'}" class="${i === 0 ? 'active' : ''}">${escHTML(o.label)}</li>`
      ).join('');
      label.textContent = options[0] ? options[0].label : '';
      root.dataset.value = options[0] ? options[0].value : '';
    },
    get value() { return root.dataset.value || ''; }
  };
}

/* ---------- hero search bar ----------
   The bar itself (text search, city select, advanced filters, live mixed
   results) is owned by smart-search.js — it searches Projects and Units
   together instead of needing a Projects/Units tab first. */

/* ============================================================
   UNITS (homepage teaser — individual for-sale homes/offices,
   optionally attached to a project) — each card cross-fades its gallery
   ============================================================ */
function unitTypesList() {
  return [...new Set(allUnits.map(u => u.type).filter(Boolean))];
}

// one photo of a card's slideshow. Only the first has an address: the next ones get theirs just
// before they are shown (window.loadSlide in data.js), not all together on page load
function cardSlide(g, i, altName) {
  const set = window.SRCSET(g);
  const picture = i === 0
    ? `src="${IMG(g, 900)}"${window.imgSet(g, window.SIZES.card)} loading="lazy"`
    : `data-src="${IMG(g, 900)}"${set ? ` data-srcset="${set}" sizes="${window.SIZES.card}"` : ''}`;
  return `<img class="pg-slide${i === 0 ? ' active' : ''}" ${picture} alt="${altName}" width="900" height="600">`;
}

function unitCardHTML(u) {
  const imgs = (u.gallery && u.gallery.length ? u.gallery : [u.cover]).filter(Boolean).slice(0, 5);
  const altName = escHTML(pick(u, 'name', 'nameAr'));
  const slides = imgs.map((g, i) => cardSlide(g, i, altName)).join('');
  const dots = imgs.length > 1
    ? `<div class="pg-dots">${imgs.map((_, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div>` : '';
  const specs = [];
  if (u.beds) specs.push(`${u.beds} ${t('Beds')}`);
  if (u.baths) specs.push(`${u.baths} ${t('Baths')}`);
  if (u.area) specs.push(u.area);
  return `
  <a class="project reveal" href="${window.buildUrl('unit', u)}">
    <div class="project-img" data-gallery>${slides}<div class="pg-shade"></div>${dots}${window.cardContact ? window.cardContact.markup(pick(u, 'name', 'nameAr')) : ''}</div>
    <div class="project-body">
      <span class="project-tag">${u.type ? t(u.type) : ''}</span>
      <h3>${pick(u, 'name', 'nameAr')}</h3>
      <p>${specs.join(' · ')}</p>
      <div class="project-foot"><span>${window.t ? t(window.biText(u.location || '')) : window.biText(u.location || '')}</span><span>${window.formatPrice ? window.formatPrice(u.price) : (u.price || '')}</span></div>
    </div>
  </a>`;
}

function renderUnits(filterType = 'all') {
  const wrap = document.getElementById('unitList');
  if (!wrap) return;
  const list = (filterType === 'all' ? allUnits : allUnits.filter(u => u.type === filterType)).slice(0, 8);
  wrap.innerHTML = list.length ? list.map(unitCardHTML).join('')
    : `<p style="grid-column:1/-1;color:var(--ink-soft)">${t('No units published yet — check back soon!')}</p>`;
  cycleGalleries('#unitList', '.project', 3200);
  if (window.cardContact) window.cardContact.wire(wrap);
  revealElements([...wrap.querySelectorAll('.reveal')]);
}

function renderUnitChips() {
  const wrap = document.getElementById('unitTypeChips');
  if (!wrap || !allUnits.length) return;
  const types = unitTypesList();
  wrap.innerHTML = `<button class="chip active" data-type="all">${t('All')}</button>`
    + types.map(ty => `<button class="chip" data-type="${escHTML(ty)}">${t(ty)}</button>`).join('');
  wrap.querySelectorAll('.chip').forEach(b => b.addEventListener('click', () => {
    wrap.querySelector('.active')?.classList.remove('active');
    b.classList.add('active');
    // rows beyond the first few arrive whole only with the complete list
    fullListsReady.then(() => { if (b.classList.contains('active')) renderUnits(b.dataset.type); });
  }));
}

/* ============================================================
   HOME PICKS — "Featured Projects" and "Ready to Move", driven by the
   per-project / per-unit switches in the admin. Projects first, then units;
   a section with nothing switched on stays hidden.
   ============================================================ */
function renderHomePicks() {
  [['featured', 'featuredList', 'isFeatured'], ['readynow', 'readyList', 'readyToMove']].forEach(([secId, listId, flag]) => {
    const sec = document.getElementById(secId), wrap = document.getElementById(listId);
    if (!sec || !wrap) return;
    const ps = allProjects.filter(p => p[flag]), us = allUnits.filter(u => u[flag]);
    if (!ps.length && !us.length) { sec.hidden = true; return; }
    wrap.innerHTML = ps.map(projectCardHTML).join('') + us.map(unitCardHTML).join('');
    sec.hidden = false;
    cycleGalleries('#' + listId, '.project', 3200);
    if (window.cardContact) window.cardContact.wire(wrap);
    revealElements([...wrap.querySelectorAll('.reveal')]);
  });
}

/* ============================================================
   CITIES
   ============================================================ */
function renderCities(cities, projectList) {
  const wrap = document.getElementById('cityGrid');
  if (!wrap || !cities.length) return;
  const counts = {};
  (projectList || []).forEach(pr => { if (pr.cityId) counts[pr.cityId] = (counts[pr.cityId] || 0) + 1; });
  // real <a href> — not a JS-only onClick — so a crawler following links
  // (rather than executing JS) can actually reach the city-filtered listing
  wrap.innerHTML = cities.map(c => {
    const size = c.size === 'big' ? ' big' : c.size === 'wide' ? ' wide' : '';
    const w = size ? 900 : 700;
    const n = counts[c.id] || 0;
    const label = n === 1 ? t('1 Project') : `${n.toLocaleString()} ${t('Projects')}`;
    // Arabic visitors see the city's Arabic name (set in the admin) and country
    const nm = escHTML((isAr() && c.name_ar) ? c.name_ar : (window.t ? t(c.name) : c.name));
    // a city without projects has no page of its own
    return `<a class="city-card${size} reveal" href="${n ? landingHref('city', c) : 'projects.html'}" aria-label="${t('View projects in')} ${nm}">
      <img class="city-card-img" src="${IMG(c.image, w)}"${window.imgSet(c.image, window.SIZES.half)} alt="${nm}" width="${w}" height="${Math.round(w * 0.72)}" loading="lazy">
      <div class="city-meta"><h3>${nm}</h3><p>${c.country ? t(c.country) : ''}</p></div>
      <span class="city-count">${label}</span>
    </a>`;
  }).join('');
}

/* ============================================================
   RECENT PROJECTS (first 4) — each card cross-fades its gallery
   ============================================================ */
// a project card's short line; an English-only one is left out on the Arabic page, as in the
// first copy the server sends (api/preload.js)
function cardLine(text) {
  const line = window.biText(text || '');
  return isAr() && !/[؀-ۿ]/.test(line) ? '' : line;
}

function projectCardHTML(p) {
    const imgs = (p.gallery && p.gallery.length ? p.gallery : [p.cover]).filter(Boolean).slice(0, 5);
    const altName = escHTML(pick(p, 'name', 'nameAr'));
    const slides = imgs.map((g, i) => cardSlide(g, i, altName)).join('');
    const dots = imgs.length > 1
      ? `<div class="pg-dots">${imgs.map((_, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div>` : '';

    const devLine = p.developer ? `
      <div class="project-dev">
        <span class="av${p.developerLogo ? ' has-logo' : ''}">${p.developerLogo ? `<img src="${IMG(p.developerLogo, 80)}" alt="" width="80" height="80" loading="lazy">` : escHTML((p.developer || '·').charAt(0))}</span>
        <span>${window.t ? t('Developed by') : 'Developed by'} <b>${escHTML(p.developer)}</b></span>
      </div>` : '';

    const consultants = (p.consultants || []).filter(c => c && (c.name || c.logo));
    const consultantsLine = consultants.length ? `
      <div class="project-consultants">
        <span class="pc-label">${window.t ? t('Executive Consultants') : 'Executive Consultants'}</span>
        <div class="pc-avatars">${consultants.map(c => c.logo
          ? `<img class="pc-avatar" src="${IMG(c.logo, 60)}" alt="" title="${escHTML(c.name || '')}" width="60" height="60" loading="lazy">`
          : `<span class="pc-avatar pc-avatar-fallback" title="${escHTML(c.name || '')}">${escHTML((c.name || '·').charAt(0))}</span>`
        ).join('')}</div>
        <span class="pc-names">${consultants.map(c => escHTML(c.name)).filter(Boolean).join(', ')}</span>
      </div>` : '';

    return `
    <a class="project reveal" href="${window.buildUrl('project', p)}">
      <div class="project-img" data-gallery>${slides}<div class="pg-shade"></div>${dots}${window.cardContact ? window.cardContact.markup(pick(p, 'name', 'nameAr')) : ''}</div>
      <div class="project-body">
        <span class="project-tag">${p.category ? t(p.category) : ''}</span>
        <h3>${pick(p, 'name', 'nameAr')}</h3>
        <p>${cardLine(p.tagline)}</p>
        ${devLine}
        ${consultantsLine}
        <div class="project-foot"><span>${window.t ? t(window.cityText(p.city || p.location || '')) : window.cityText(p.city || p.location || '')}</span><span>${p.year || ''}</span></div>
      </div>
    </a>`;
}

function renderProjects(projects) {
  const wrap = document.getElementById('projectList');
  if (!wrap || !projects.length) return;
  wrap.innerHTML = projects.slice(0, 4).map(projectCardHTML).join('');
  cycleGalleries('#projectList', '.project', 3200);
  if (window.cardContact) window.cardContact.wire(wrap);
}

/* ============================================================
   GENERIC GALLERY ROTATOR — cross-fades [data-gallery] blocks,
   staggered so they don't flip in sync; hover advances + speeds up
   ============================================================ */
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

/* ============================================================
   HERO — auto-swiping skyline gallery (Ken Burns)
   ============================================================ */
function initHeroGallery(cities, content) {
  const box = document.getElementById('heroSkyline');
  if (!box) return;
  const heroImgs = content && content.hero && Array.isArray(content.hero.images) ? content.hero.images.filter(Boolean) : [];
  const imgs = (heroImgs.length ? heroImgs
    : (cities && cities.length ? cities.map(c => c.image) : [
        '1486325212027-8081e485255e', '1512453979798-5ea266f8880c',
        '1496442226666-8d4d0e62e6e9', '1513635269975-59663e0ac1ad', '1540959733332-eab4deabeeaf'
      ])).filter(Boolean);
  if (!imgs.length) return;
  // the first photo is already in the page (sent by the server): it stays, so it is never loaded
  // twice. The others get their address one slide before they are shown, not all at once
  const show = (img, g) => {
    const set = window.SRCSET ? window.SRCSET(g) : '';
    if (set) { img.sizes = window.SIZES.hero; img.srcset = set; } else { img.removeAttribute('srcset'); }
    // browsers choose from srcset; the plain address is phone-sized on a phone all the same
    img.src = IMG(g, window.screenWidth ? window.screenWidth(960, 1600) : 1600);
  };
  let first = box.querySelector('img.hero-slide');
  if (!first) { first = document.createElement('img'); first.className = 'hero-slide active'; first.alt = ''; first.fetchPriority = 'high'; }
  // the cities may come in another order than the server saw: start with the photo already shown
  // (the crawler version writes the full address, the scripts the short one)
  const short = (u) => String(u || '').replace(/^https:\/\/www\.aqar-factory\.com/, '');
  const at = imgs.findIndex(g => short(IMG(g, 1600)) === short(first.getAttribute('src')));
  if (at > 0) imgs.unshift(imgs.splice(at, 1)[0]);
  else if (at < 0) show(first, imgs[0]);
  box.querySelectorAll('.hero-slide').forEach(el => { if (el !== first) el.remove(); });
  if (!first.parentNode) box.appendChild(first);
  const slides = [first].concat(imgs.slice(1).map(() => {
    const img = document.createElement('img');
    img.className = 'hero-slide'; img.alt = ''; img.width = 1600; img.height = 900;
    box.appendChild(img);
    return img;
  }));
  if (slides.length < 2) return;
  const load = (k) => { if (!slides[k].getAttribute('src')) show(slides[k], imgs[k]); };
  setTimeout(() => load(1), 3000);
  let i = 0;
  setInterval(() => {
    const next = (i + 1) % slides.length;
    load(next);
    slides[i].classList.remove('active');
    i = next;
    slides[i].classList.add('active');
    setTimeout(() => load((next + 1) % slides.length), 2000);
  }, 5500);
}

/* ============================================================
   DEVELOPERS
   ============================================================ */
function renderDevelopers(devs) {
  const wrap = document.getElementById('logoWall');
  if (!wrap || !devs.length) return;
  // each logo opens that developer's projects (with its paragraph, if any)
  const href = d => landingHref('developer', d);
  const item = d => d.logo
    ? `<a class="logo" href="${href(d)}"><img src="${IMG(d.logo, 240)}" alt="${d.name}" width="180" height="64" loading="lazy"></a>`
    : `<a class="logo" href="${href(d)}">${d.name}</a>`;
  // render the set twice so the -50% marquee loops seamlessly
  const set = devs.map(item).join('');
  wrap.innerHTML = `<div class="logo-track">${set}${set}</div>`;
  // Duration scales with content width so the scroll speed (~60px/s) stays
  // comfortable to read no matter how many developers are listed — a fixed
  // duration got faster every time more logos were added. Clamped so a
  // short list doesn't rush by and a long one doesn't crawl to a near-stop.
  const track = wrap.querySelector('.logo-track');
  const singleSetWidth = track.scrollWidth / 2;
  track.style.animationDuration = Math.min(150, Math.max(20, singleSetWidth / 60)) + 's';
}

/* ============================================================
   EDITABLE SITE CONTENT (hero / stats / cta)
   ============================================================ */
function applyContent(c) {
  if (!c) return;
  const isAr = !!(window.i18n && window.i18n.lang === 'ar');
  const pick = (obj, key) => (isAr && obj[key + '_ar']) ? obj[key + '_ar'] : obj[key];
  if (c.sections && c.sections.testimonials === false) {
    const sec = document.querySelector('.testimonials');
    if (sec) sec.style.display = 'none';
  }
  if (c.hero) {
    const h = c.hero;
    const eye = document.querySelector('.hero-eyebrow');
    const title = document.querySelector('.hero-title');
    const sub = document.querySelector('.hero-sub');
    const eyebrow = pick(h, 'eyebrow'), titleA = pick(h, 'titleA'), titleB = pick(h, 'titleB'), subText = pick(h, 'sub');
    // the server usually wrote these words already: writing them again would make the browser
    // count the title as painted only now (a later "largest paint")
    const words = (x) => String(x || '').replace(/\s+/g, ' ').trim();
    const differs = (el, text) => words(el.textContent) !== words(text);
    if (eye && eyebrow && differs(eye, eyebrow)) eye.textContent = eyebrow;
    if (title && (titleA || titleB) && differs(title, `${titleA || ''} ${titleB || ''}`)) title.innerHTML = `${titleA || ''} <span>${titleB || ''}</span>`;
    if (sub && subText && differs(sub, subText)) sub.textContent = subText;
  }
  if (c.stats) {
    const lead = document.querySelector('.journey-lead');
    const leadText = pick(c.stats, 'lead');
    if (lead && leadText) lead.textContent = leadText;
  }
  if (c.cta) {
    const banner = document.querySelector('.cta-text');
    if (banner) {
      const h2 = banner.querySelector('h2'), p = banner.querySelector('p'), btn = banner.querySelector('.btn');
      const titleA = pick(c.cta, 'titleA'), titleB = pick(c.cta, 'titleB'), text = pick(c.cta, 'text'), button = pick(c.cta, 'button');
      if (h2 && (titleA || titleB)) h2.innerHTML = `${titleA || ''}<br/>${emLast(titleB || '')}`;
      if (p && text) p.textContent = text;
      if (btn && button) btn.textContent = button;
    }
  }
}

/* ============================================================
   HERO — typewriter on the second line ("Real Estate" stays fixed)
   ============================================================ */
function initHeroTyping() {
  const span = document.querySelector('.hero-title span');
  if (!span) return;
  const first = (span.textContent || '').trim() || 'Done Right';
  const isAr = !!(window.i18n && window.i18n.lang === 'ar');
  const more = isAr
    ? ['بمنتهى البساطة', 'بمفهوم جديد', 'مصممة من أجلك']
    : ['Made Simple', 'Reimagined', 'Built for You'];
  const phrases = [...new Set([first, ...more])];

  span.innerHTML = '<span class="tw"></span><span class="caret"></span>';
  const tw = span.querySelector('.tw');
  tw.textContent = first;   // the words already on the screen stay; the typing starts by erasing them
  let pi = 0, ci = first.length, deleting = true;

  function tick() {
    const word = phrases[pi];
    ci += deleting ? -1 : 1;
    tw.textContent = word.slice(0, ci);
    let delay = deleting ? 55 : 105;
    if (!deleting && ci === word.length) { deleting = true; delay = 1700; }
    else if (deleting && ci === 0) { deleting = false; pi = (pi + 1) % phrases.length; delay = 380; }
    setTimeout(tick, delay);
  }
  setTimeout(tick, 2600);
}

/* ============================================================
   STARFIELD — drifting, twinkling particles on a <canvas>
   ============================================================ */
function initStarfield(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const light = canvas.classList.contains('stars--light');
  // footer (light) keeps white stars; everywhere else sits on a light/white
  // background, so use a mid gray that stays visible.
  const rgb = light ? '255,255,255' : '90,104,122';
  const COUNT = light ? 90 : 80;
  const MAX = light ? 0.55 : 0.6;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = 0, h = 0, stars = [], t = 0;

  function resize() {
    const r = canvas.getBoundingClientRect();
    w = canvas.width = Math.max(1, r.width * dpr);
    h = canvas.height = Math.max(1, r.height * dpr);
  }
  function seed() {
    stars = Array.from({ length: COUNT }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      r: (Math.random() * 1.4 + 0.4) * dpr,
      phase: Math.random() * 6.28, sp: Math.random() * 0.6 + 0.2,
      vx: (Math.random() - 0.5) * 0.14 * dpr, vy: (Math.random() - 0.5) * 0.14 * dpr
    }));
  }
  function draw() {
    ctx.clearRect(0, 0, w, h);
    stars.forEach(s => {
      const tw = Math.sin(t * s.sp + s.phase) * 0.5 + 0.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, 6.2832);
      ctx.fillStyle = `rgba(${rgb},${(MAX * (0.25 + 0.75 * tw)).toFixed(3)})`;
      ctx.fill();
    });
  }
  // the animation only runs while the canvas is near the screen: the footer's stars used to be
  // redrawn 60 times a second from the first second on, 25,000 px below the visitor
  let raf = 0, running = false;
  function frame() {
    if (!running) return;
    t += 0.016;
    stars.forEach(s => {
      s.x += s.vx; s.y += s.vy;
      if (s.x < 0) s.x = w; else if (s.x > w) s.x = 0;
      if (s.y < 0) s.y = h; else if (s.y > h) s.y = 0;
    });
    draw();
    raf = requestAnimationFrame(frame);
  }
  function start() { if (!running) { running = true; raf = requestAnimationFrame(frame); } }
  function stop() { running = false; cancelAnimationFrame(raf); }
  resize(); seed();
  if (reduce) { draw(); }
  else if ('IntersectionObserver' in window) {
    new IntersectionObserver(es => es.forEach(e => (e.isIntersecting ? start() : stop())), { rootMargin: '120px' }).observe(canvas);
  } else { start(); }
  window.addEventListener('resize', () => { resize(); seed(); if (reduce) draw(); });
  // re-measure once after layout settles (footer height, fonts)
  setTimeout(() => { resize(); seed(); if (reduce) draw(); }, 500);
}
function initStarfields() {
  document.querySelectorAll('canvas.stars').forEach(initStarfield);
}

/* ============================================================
   SCROLL REVEALS + STAT COUNTERS (run after dynamic render)
   ============================================================ */
// shared across every call — renderUnits() re-renders #unitList's cards on
// every unit-type chip click (script.js's own chip wiring further up), each
// time injecting brand-new `.reveal` elements that the ORIGINAL one-time
// wireReveals() snapshot at boot never knew existed, so they stayed at
// `.reveal`'s default opacity:0 forever (nothing ever added `.in`). Pulling
// the observer out into this reusable function, called again after every
// dynamic re-render, fixes that without duplicating the IO setup.
let revealObserver = null;
function revealElements(els) {
  if (!els.length) return;
  const show = el => el.classList.add('in');
  const inView = el => { const r = el.getBoundingClientRect(); return r.top < innerHeight * 0.92 && r.bottom > 0; };

  // Reveal anything already on screen immediately — covers cases where the
  // IntersectionObserver is throttled (e.g. the tab loaded in the background)
  // so above-the-fold content & images never sit invisible.
  // read every position first, then write: no layout is forced per element
  const now = els.filter(inView);
  const below = els.filter(el => !el.classList.contains('in') && el.getBoundingClientRect().top >= innerHeight);
  now.forEach(show);

  if ('IntersectionObserver' in window) {
    below.forEach(el => el.classList.add('wait'));
    if (!revealObserver) {
      revealObserver = new IntersectionObserver((entries) => {
        entries.forEach(en => { if (en.isIntersecting) { show(en.target); revealObserver.unobserve(en.target); } });
      }, { threshold: .12, rootMargin: '0px 0px -8% 0px' });
    }
    els.forEach(el => { if (!el.classList.contains('in')) revealObserver.observe(el); });
  } else {
    els.forEach(show);
  }

  // Safety net: never leave content permanently hidden if the observer never fires.
  setTimeout(() => els.forEach(show), 4000);
}

function wireReveals() {
  revealElements([...document.querySelectorAll('.reveal')]);

  const cio = new IntersectionObserver((entries) => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      const el = en.target;
      const target = +el.dataset.count;
      const suffix = el.dataset.suffix || '';
      const dur = 1600, start = performance.now();
      const fmt = n => n >= 1000 ? n.toLocaleString() : n;
      function tick(now) {
        const p = Math.min((now - start) / dur, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = fmt(Math.round(target * eased)) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
      cio.unobserve(el);
    });
  }, { threshold: .5 });
  document.querySelectorAll('.stat-num').forEach(c => cio.observe(c));
}

/* ============================================================
   HEADER + MOBILE NAV (no data needed)
   ============================================================ */
(function chrome() {
  const header = document.getElementById('header');
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 30);
  onScroll(); window.addEventListener('scroll', onScroll, { passive: true });
  // re-check on back/forward-cache restores and late layout/scroll-anchor shifts,
  // so the header never gets stuck transparent over busy page content
  window.addEventListener('pageshow', onScroll);
  window.addEventListener('load', onScroll);

  const nav = document.getElementById('nav');
  const navToggle = document.getElementById('navToggle');
  navToggle.addEventListener('click', () => nav.classList.toggle('open'));
  nav.addEventListener('click', e => { if (e.target.tagName === 'A') nav.classList.remove('open'); });
  document.addEventListener('click', e => {
    if (nav.classList.contains('open') && !nav.contains(e.target) && !navToggle.contains(e.target)) nav.classList.remove('open');
  });

  /* subtle hero parallax — content drifts up & fades, skyline drifts slower */
  const content = document.querySelector('.hero-content');
  const sky = document.getElementById('heroSkyline');
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY;
      if (y < 820) {
        if (content) { content.style.transform = `translateY(${y * 0.18}px)`; content.style.opacity = String(Math.max(0, 1 - y / 620)); }
        if (sky) sky.style.transform = `translateY(${y * 0.08}px)`;
      }
      ticking = false;
    });
  }, { passive: true });
})();

/* ============================================================
   BOOT
   ============================================================ */
(async function init() {
  const S = window.store;
  // the hero text is static markup: show it now instead of after the data has loaded and the page
  // has been drawn (the largest paint of the page was waiting for that)
  revealElements([...document.querySelectorAll('.hero .reveal')]);
  try {
    // first paint from the rows the server put in the page (whole rows for the
    // cards shown, a few facts for the rest); the complete lists follow below
    const [cities, projects, units, devs, content] = await Promise.all([
      S.getCities(), S.getProjects({ quick: true }), S.getUnits ? S.getUnits({ quick: true }) : [], S.getDevelopers(), S.getContent(),
      S.getCategories ? S.getCategories() : null
    ]);
    allProjects = projects || [];
    allUnits = units || [];
    window.registerCities(cities);
    if (window.__PRELOAD_PARTIAL) {
      fullListsReady = Promise.all([S.getProjects(), S.getUnits ? S.getUnits() : []]).then(([p, u]) => {
        if (Array.isArray(p) && p.length) allProjects = p;
        if (Array.isArray(u) && u.length) allUnits = u;
        if (window.smartSearch && window.smartSearch.refreshData) window.smartSearch.refreshData(cities || [], allProjects, allUnits, devs || []);
      }).catch(() => {});
    }
    applyContent(content);
    // rows that came as a few facts have no name yet: the search starts from the whole rows, and
    // takes the complete lists (refreshData above) as soon as they are in
    const named = (rows) => (window.__PRELOAD_PARTIAL ? rows.filter(r => r.name) : rows);
    if (window.smartSearch) window.smartSearch.setData(cities || [], named(allProjects), named(allUnits), devs || []);
    initHeroTyping();
    renderHomePicks();
    renderUnitChips();
    renderUnits();
    renderCities(cities || [], allProjects);
    initHeroGallery(cities || [], content);
    renderProjects(projects || []);
    renderDevelopers(devs || []);
  } catch (e) {
    console.error('Realteek: data load failed', e);
  }
  (window.requestIdleCallback || (f => setTimeout(f, 300)))(initStarfields, { timeout: 2000 });
  wireReveals();
})();
