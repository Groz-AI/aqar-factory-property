/* ============================================================
   Shared JSON-LD builders — loaded as a plain <script> by the detail
   pages (project.js / unit.js / blog-post.js read window.SchemaHelpers)
   AND require()'d by api/bot-render.js, so the markup a crawler gets and
   the markup a real browser/validator gets can never drift apart.
   ============================================================ */
(function (root) {
  const SITE = 'https://www.aqar-factory.com';
  const ORG_ID = SITE + '/#organization';
  const WEBSITE_ID = SITE + '/#website';

  const decodeEntities = (s) => s
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

  // block text is rich-text HTML; line structure (<br>, block-level closes)
  // is what separates a question from its answer, so keep it as newlines
  function htmlToLines(html) {
    return decodeEntities(String(html || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|h[1-6]|li|div|tr|td|th|table|ul|ol)>/gi, '\n')
      .replace(/<[^>]+>/g, ''))
      .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  }

  const ENDS_WITH_QUESTION = /[?؟]$/;

  // Only emits Q&A that is literally on the page: a line ending in "?"/"؟"
  // immediately followed by a non-question line is taken as question +
  // answer. Anything less clear-cut is skipped, and fewer than 2 pairs
  // means no FAQPage at all - a mismatch between FAQ markup and visible
  // content is a structured-data policy violation, so this errs on silence.
  const BULLET = /^([•\-*▪✔✅►◦]|\d+[.)-])\s*/;

  function extractFaq(blocks) {
    const lines = []; // { text, block }
    (blocks || []).forEach((b, bi) => {
      if (!b || !b.text || (b.type !== 'paragraph' && b.type !== 'heading')) return;
      for (const text of htmlToLines(b.text)) lines.push({ text, block: bi });
    });
    const pairs = [];
    const seen = new Set();
    for (let i = 0; i < lines.length - 1; i++) {
      const q = lines[i].text;
      // long rhetorical marketing lines ("can you imagine owning...?") are
      // not questions a visitor asked; real FAQ questions are short
      if (!ENDS_WITH_QUESTION.test(q) || q.length < 10 || q.length > 120) continue;
      const first = lines[i + 1];
      if (ENDS_WITH_QUESTION.test(first.text)) continue;
      // an answer that introduces a list ("...if you are looking for:")
      // continues through that list, but never past its own content block
      // or into the next question
      let answer = first.text;
      let inList = /[:：]$/.test(answer);
      let j = i + 2;
      while (j < lines.length && lines[j].block === first.block && !ENDS_WITH_QUESTION.test(lines[j].text)
        && (inList || BULLET.test(lines[j].text)) && answer.length < 1200) {
        answer += ' ' + lines[j].text;
        if (/[:：]$/.test(lines[j].text)) inList = true;
        j++;
      }
      // a short "answer" is almost always the next section's heading, not
      // a reply to the line above it
      if (answer.length < 30 || answer.length > 1500) continue;
      if (!seen.has(q)) { seen.add(q); pairs.push({ q, a: answer }); }
      i = j - 1;
    }
    return pairs.length >= 2 ? pairs : [];
  }

  // FAQs the admin typed in (projects.faqs / faqs_ar etc.): keep only
  // complete, text-only pairs. The same cleaned list feeds the visible
  // accordion and the FAQPage markup, so the two can never disagree.
  function normalizeFaqs(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const f of list) {
      const q = f && typeof f.q === 'string' ? f.q.replace(/\s+/g, ' ').trim() : '';
      const a = f && typeof f.a === 'string' ? f.a.replace(/\r/g, '').trim() : '';
      if (q && a) out.push({ q, a });
    }
    return out;
  }

  // typed FAQs win; otherwise fall back to Q&A found in the article text
  // (which is on the page too, so markup still matches what's visible)
  function pageFaq(manualList, articleBlocks) {
    const manual = normalizeFaqs(manualList);
    return manual.length ? manual : extractFaq(articleBlocks);
  }

  const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // click-to-open list; <details> works without JavaScript, is keyboard
  // accessible, and keeps every answer in the HTML for crawlers
  function faqItemsHtml(pairs) {
    return (pairs || []).map((p) =>
      `<details class="faq-item"><summary>${escHtml(p.q)}</summary><div class="faq-answer">${escHtml(p.a).replace(/\n/g, '<br>')}</div></details>`
    ).join('');
  }

  function faqNode(pairs, pageUrl) {
    if (!pairs || !pairs.length) return null;
    return {
      '@type': 'FAQPage',
      '@id': pageUrl + '#faq',
      mainEntity: pairs.map((p) => ({
        '@type': 'Question', name: p.q,
        acceptedAnswer: { '@type': 'Answer', text: p.a }
      }))
    };
  }

  // mirrors the visible breadcrumb on project.html / unit.html /
  // blog-post.html exactly (same labels i18n.js renders in Arabic)
  const CRUMB_LABELS = {
    en: { home: 'Home', project: 'Projects', unit: 'Units', blog: 'Blog' },
    ar: { home: 'الرئيسية', project: 'مشاريع', unit: 'الوحدات', blog: 'المدونة' }
  };
  const LIST_PATH = { project: '/projects.html', unit: '/units.html', blog: '/blog.html' };

  // a project / unit with a city page: Home / City / Name; otherwise Home / list / Name
  function breadcrumbNode(kind, isAr, name, pageUrl, city) {
    const L = CRUMB_LABELS[isAr ? 'ar' : 'en'];
    const middle = city && kind !== 'blog' ? { name: city.name, item: SITE + city.href }
      : { name: L[kind], item: SITE + (isAr ? '/ar' : '') + LIST_PATH[kind] };
    return {
      '@type': 'BreadcrumbList',
      '@id': pageUrl + '#breadcrumb',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: L.home, item: SITE + (isAr ? '/ar' : '/') },
        { '@type': 'ListItem', position: 2, name: middle.name, item: middle.item },
        { '@type': 'ListItem', position: 3, name, item: pageUrl }
      ]
    };
  }

  // ---------- does the English page have English text? ----------
  const arabicShare = (s) => {
    const a = (String(s).match(/[\u0600-\u06ff]/g) || []).length;
    const l = (String(s).match(/[A-Za-z]/g) || []).length;
    return a + l ? a / (a + l) : 0;
  };
  // table: 'projects' | 'units' | 'blog_posts' (database rows). False when the English page would show
  // an Arabic title, or Arabic body text: it is then kept out of Google until translated.
  // a project / unit is on the English site only when it was published there too (the admin's
  // "Published in English"; rows of other tables have no such column)
  const onEnglishSite = (row) => !row || row.published_en !== false;
  // the same as a database filter, for a query made for one language
  const englishFilter = (table, ar) => (!ar && (table === 'projects' || table === 'units') ? '&published_en=eq.true' : '');

  function hasEnglish(row, table) {
    if (!row) return true;
    if (!onEnglishSite(row)) return false;
    const title = row.seo_title || row.name || row.title || '';
    const blocks = table === 'projects' ? row.about_blocks : table === 'units' ? row.description_blocks : row.blocks;
    let body = (Array.isArray(blocks) ? blocks : []).map(b => (b && b.text ? String(b.text) : '')).join(' ');
    if (!body.trim()) body = table === 'projects' ? (row.about || []).join(' ') : table === 'units' ? row.description || '' : row.excerpt || '';
    body = body.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').slice(0, 20000);
    if (arabicShare(title) > 0.5) return false;
    return !(body.trim().length >= 200 && arabicShare(body) > 0.6);
  }

  // ---------- the city of a project / unit ----------
  // rows come from the database (city_id) or from store.js (cityId)
  const cityIdOf = (x) => (x && (x.city_id || x.cityId)) || null;
  // the city a project / unit belongs to: linked by id, else by the city's name; a unit without its
  // own takes its project's. Only a city that has a page (at least one project) is returned.
  function pageCity(item, parent, cities, projects) {
    for (const x of [item, parent]) {
      if (!x) continue;
      const id = cityIdOf(x);
      const city = (cities || []).find(c => (id ? c.id === id : !!x.city && c.name === x.city));
      if (city && (!projects || !projects.length || projects.some(p => (cityIdOf(p) ? cityIdOf(p) === city.id : p.city === city.name)))) return city;
    }
    return null;
  }
  // { name, href } of that city's page in the page's language
  function cityLink(city, isAr, translate) {
    if (!city) return null;
    const name = (isAr && (city.name_ar || (translate && translate(city.name)))) || city.name;
    return { name, href: `${isAr ? '/ar' : ''}/city/${encodeURIComponent(entityUrlSlug(city))}` };
  }

  // ---------- related articles and projects of an article ----------
  // lower case, Arabic spelling variants folded, words separated by single spaces
  const fold = (s) => ' ' + String(s || '').toLowerCase().replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ')
    .replace(/[\u064b-\u065f\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim() + ' ';
  const named = (text, ...names) => names.some(n => { const f = fold(n); return f.trim().length >= 4 && text.includes(f); });
  const blockStrings = (blocks) => (Array.isArray(blocks) ? blocks : []).flatMap(b => !b ? [] : [
    b.text, b.url, b.left && b.left.text, b.right && b.right.text, ...(Array.isArray(b.cells) ? b.cells.flat().map(c => c && c.text) : [])
  ]).filter(Boolean);
  const headline = (p) => [p.title, p.titleAr, p.title_ar, ...(p.tags || []), ...(p.tagsAr || p.tags_ar || [])].filter(Boolean);

  // projects: linked in the text first, then named in it, then of a developer / city it talks about.
  // articles: shared projects, developers, cities, tags and title words, newest first among equals.
  function relatedForPost(post, posts, projects, cities, developers) {
    const strings = [...headline(post), post.excerpt, post.excerptAr, post.excerpt_ar, ...blockStrings(post.blocks), ...blockStrings(post.blocksAr || post.blocks_ar)].filter(Boolean);
    const raw = strings.join(' ');
    const text = fold(raw);
    const linked = new Set();
    for (const m of raw.matchAll(/\/(?:project|unit)\/([^"'?#<\s)]+)/g)) {
      try { linked.add(decodeURIComponent(m[1])); } catch (_) { linked.add(m[1]); }
    }
    const devs = (developers || []).filter(d => named(text, d.name, d.name_ar));
    const places = (cities || []).filter(c => named(text, c.name, c.name_ar));
    const devIds = new Set(devs.map(d => d.id));
    const cityIds = new Set(places.map(c => c.id));

    const scored = (projects || []).map((p, i) => {
      let score = 0;
      if ([p.slug, p.slug_ar, p.slugAr, p.id].some(s => s && linked.has(s))) score += 100;
      if (named(text, p.name, p.nameAr, p.name_ar)) score += 50;
      if (devIds.has(p.developer_id || p.developerId)) score += 10;
      if (cityIds.has(cityIdOf(p))) score += 5;
      return { p, score, i, featured: p.is_featured || p.isFeatured ? 1 : 0 };
    });
    // the places and developers of the projects it names: the rest of the list is filled from those
    const named_ = scored.filter(x => x.score >= 50);
    const nearCities = new Set(named_.map(x => cityIdOf(x.p)).filter(Boolean));
    const nearDevs = new Set(named_.map(x => x.p.developer_id || x.p.developerId).filter(Boolean));
    scored.forEach((x) => {
      if (x.score >= 50) return;
      if (nearCities.has(cityIdOf(x.p))) x.score += 8;
      if (nearDevs.has(x.p.developer_id || x.p.developerId)) x.score += 6;
    });
    scored.sort((a, b) => b.score - a.score || b.featured - a.featured || a.i - b.i);
    const strong = scored.filter(x => x.score >= 50).slice(0, 6);
    const relatedProjects = strong.concat(scored.filter(x => x.score < 50)).slice(0, Math.max(3, strong.length)).map(x => x.p);

    const myTags = new Set(headline(post).slice(post.titleAr || post.title_ar ? 2 : 1).map(fold));
    const myWords = new Set(fold([post.title, post.titleAr || post.title_ar].join(' ')).split(' ').filter(w => w.length >= 4));
    const relatedPosts = (posts || []).filter(o => o !== post && (o.slug || o.id) !== (post.slug || post.id)).map(o => {
      const head = fold(headline(o).join(' ') + ' ' + (o.excerpt || '') + ' ' + (o.excerptAr || o.excerpt_ar || ''));
      let score = 0;
      (o.tags || []).concat(o.tagsAr || o.tags_ar || []).forEach(t => { if (myTags.has(fold(t))) score += 6; });
      devs.forEach(d => { if (named(head, d.name, d.name_ar)) score += 6; });
      places.forEach(c => { if (named(head, c.name, c.name_ar)) score += 4; });
      new Set(head.split(' ')).forEach(w => { if (myWords.has(w)) score += 1; });
      return { o, score, date: String(o.publishedAt || o.published_at || o.created_at || '') };
    }).sort((a, b) => b.score - a.score || b.date.localeCompare(a.date)).slice(0, 4).map(x => x.o);

    return { posts: relatedPosts, projects: relatedProjects };
  }

  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayIdx = (d) => DAYS.findIndex((x) => x.toLowerCase().startsWith(String(d).toLowerCase().slice(0, 3)));
  const to24 = (h, m, ap) => {
    let hh = Number(h) % 12;
    if (/pm/i.test(ap)) hh += 12;
    return String(hh).padStart(2, '0') + ':' + (m || '00');
  };

  // "Sunday – Thursday: 9am – 6pm" style lines only; anything else
  // ("Saturday: by appointment") is skipped rather than guessed at
  function parseHours(text) {
    const specs = [];
    const re = /^([A-Za-z]+)(?:\s*[–-]\s*([A-Za-z]+))?\s*:\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*[–-]\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i;
    for (const line of String(text || '').split(/\n/).map((s) => s.trim()).filter(Boolean)) {
      const m = line.match(re);
      if (!m) continue;
      const from = dayIdx(m[1]);
      const to = m[2] ? dayIdx(m[2]) : from;
      if (from < 0 || to < 0) continue;
      const days = [];
      for (let d = from; ; d = (d + 1) % 7) { days.push(DAYS[d]); if (d === to) break; }
      specs.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: days, opens: to24(m[3], m[4], m[5]), closes: to24(m[6], m[7], m[8]) });
    }
    return specs;
  }

  // "street, area, Cairo Governorate, Egypt" - last part is the country,
  // the one before it the governorate; the rest stays as the street line
  function parseAddress(text) {
    const parts = String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return null;
    const addr = { '@type': 'PostalAddress' };
    if (/^egypt$/i.test(parts[parts.length - 1])) { addr.addressCountry = 'EG'; parts.pop(); }
    if (parts.length > 1 && /governorate/i.test(parts[parts.length - 1])) {
      addr.addressRegion = parts.pop();
      addr.addressLocality = addr.addressRegion.replace(/\s*governorate\s*/i, '').trim();
    }
    addr.streetAddress = parts.join(', ');
    return addr;
  }

  const realUrl = (u) => typeof u === 'string' && /^https?:\/\//.test(u);

  // full company entity - same @id every detail page's lightweight
  // Organization node points at; only real, visible social links count
  function companyNode(c) {
    c = c || {};
    const sameAs = ['facebook', 'instagram', 'linkedin', 'tiktok', 'x', 'youtube']
      .filter((k) => realUrl(c[k]) && c[k + '_visible'] !== false)
      .map((k) => c[k]);
    const hours = parseHours(c.hours);
    return {
      '@id': ORG_ID,
      '@type': ['Organization', 'RealEstateAgent'],
      name: c.name || 'Aqar Factory',
      url: SITE + '/',
      logo: c.logo || undefined,
      image: c.logo || undefined,
      description: c.tagline || undefined,
      email: c.email || undefined,
      telephone: c.phone || undefined,
      address: parseAddress(c.address) || undefined,
      openingHoursSpecification: hours.length ? hours : undefined,
      areaServed: { '@type': 'Country', name: 'Egypt' },
      sameAs: sameAs.length ? sameAs : undefined,
      contactPoint: c.phone ? [{
        '@type': 'ContactPoint', telephone: c.phone, email: c.email || undefined,
        contactType: 'sales', areaServed: 'EG', availableLanguage: ['English', 'Arabic']
      }] : undefined
    };
  }

  function websiteNode() {
    return {
      '@id': WEBSITE_ID, '@type': 'WebSite', name: 'Aqar Factory', url: SITE + '/',
      inLanguage: ['en', 'ar'], publisher: { '@id': ORG_ID }
    };
  }

  // URL piece for a city / developer landing page (/city/<slug>, /developer/<slug>),
  // derived from its name so no extra column is needed
  function entitySlug(name) {
    return String(name || '').toLowerCase().replace(/,?\s*egypt\b/g, '')
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-+|-+$/g, '');
  }

  // the address piece actually used for a city / developer: its stored, stable
  // slug when the row has one, else the one derived from its name (rows
  // saved before the slug column existed)
  function entityUrlSlug(ent) {
    return (ent && (ent.slug || entitySlug(ent.name))) || '';
  }

  // A landing page is offered to Google only when it has real text of its
  // own (about 300 characters or more, in the language of the page) and at
  // least 3 projects. Each language is decided on its own.
  // A developer is also offered when it has 3+ projects but no text yet: its
  // page is then a real list of those projects (the Arabic one needs name_ar).
  // A developer with its own text needs only 1 project.
  const LANDING_MIN_CHARS = 300;
  const LANDING_MIN_PROJECTS = 3;
  function landingIndexable(ent, projectCount, ar, kind) {
    const raw = ent ? (ar ? ent.description_ar : ent.description) : '';
    const text = String(raw || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
    if (kind === 'developer') {
      if (text.length >= LANDING_MIN_CHARS && projectCount >= 1) return true;
      return projectCount >= LANDING_MIN_PROJECTS && (!ar || !!String(ent && ent.name_ar || '').trim());
    }
    return text.length >= LANDING_MIN_CHARS && projectCount >= LANDING_MIN_PROJECTS;
  }

  // the projects that belong to a city / developer: linked by id (immune to
  // renames), or by the name text for rows that were never linked
  function entityProjects(kind, ent, projects) {
    if (!ent) return [];
    const idKey = kind === 'city' ? 'city_id' : 'developer_id';
    const nameKey = kind === 'city' ? 'city' : 'developer';
    return (projects || []).filter(p => p[idKey] ? p[idKey] === ent.id : (ent.name && p[nameKey] === ent.name));
  }

  const api = { onEnglishSite, englishFilter, entitySlug, entityUrlSlug, entityProjects, landingIndexable, landingIndexable, LANDING_MIN_CHARS, LANDING_MIN_PROJECTS, SITE, ORG_ID, WEBSITE_ID, htmlToLines, extractFaq, normalizeFaqs, pageFaq, faqItemsHtml, faqNode, breadcrumbNode, pageCity, cityLink, relatedForPost, hasEnglish, companyNode, websiteNode, parseHours, parseAddress };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SchemaHelpers = api;
})(typeof window !== 'undefined' ? window : globalThis);
