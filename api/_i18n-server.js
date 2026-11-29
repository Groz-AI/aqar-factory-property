/* ============================================================
   AQAR FACTORY — Arabic text in the first HTML (server side)
   ------------------------------------------------------------
   The static pages are written in English and translated in the
   browser by i18n.js. For a visitor of an /ar/ page that meant the
   first HTML (and a visitor without JavaScript, or a page checker)
   saw English headings and an English <title>.

   This reads the very same dictionary out of i18n.js and applies it
   to the page source before it is sent, so /ar/ pages arrive in
   Arabic. The attributes (data-i18n, data-i18n-html) are left in
   place: i18n.js still runs and leaves already-Arabic text alone.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let DICT = null;

// the dictionary lives in i18n.js (shipped with this function through
// vercel.json "includeFiles"); if that file is not on disk, read it from the site
async function loadDict() {
  if (DICT) return DICT;
  let src = '';
  try { src = fs.readFileSync(path.join(__dirname, '..', 'i18n.js'), 'utf8'); } catch (_) { /* fall back below */ }
  if (!src) {
    const r = await fetch('https://www.aqar-factory.com/i18n.js', { headers: { 'x-mw-static-fetch': '1' } });
    if (!r.ok) throw new Error('i18n.js ' + r.status);
    src = await r.text();
  }
  const start = src.indexOf('const AR = {');
  const end = src.indexOf('\n  };', start);
  if (start < 0 || end < 0) { DICT = {}; return DICT; }
  const literal = src.slice(start + 'const AR = '.length, end + 4);
  DICT = vm.runInNewContext('(' + literal + ')', Object.create(null), { timeout: 1000 });
  return DICT;
}

const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (s) => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// internal links in Arabic pages must stay in /ar/: the pages are written with
// "/" and relative "projects.html" style links, which point at the English
// site from /ar and from the detail pages (they use <base href="/">)
function localizeLinksAr(html) {
  // the language switch carries id="langSwitch" before its href, so it is skipped
  return html.replace(/(<a\s(?:[^>]*?\s)?href=")([^"]*)(")/gi, (m, a, href, c) => {
    if (/id="langSwitch"/.test(a)) return m;
    let to = null;
    if (href === '/') to = '/ar';
    else if (/^\/#/.test(href)) to = '/ar' + href.slice(1);
    else if (/^[a-z-]+\.html([?#].*)?$/i.test(href)) to = '/ar/' + href;
    return to ? a + to + c : m;
  });
}

// The language switch in every page's source is <a id="langSwitch" href="/ar"
// role="button"> — fine for the home page, but on any other page a reader of the
// raw HTML (Google, a link checker, a screen reader) saw a "button" that leads
// to the Arabic HOME page. Write the real target — this same page in the other
// language — into the first HTML. i18n.js keeps refining it in the browser.
// enPath / arPath are site paths ("/projects.html", "/ar/projects.html"), or full URLs.
function setLangSwitch(html, ar, enPath, arPath) {
  const toPath = (u) => String(u || '').replace(/^https?:\/\/[^/]+/, '') || '/';
  const target = toPath(ar ? enPath : arPath);
  return html.replace(/<a class="lang-switch" id="langSwitch" href="[^"]*" role="button">/, () =>
    `<a class="lang-switch" id="langSwitch" href="${target.replace(/"/g, '&quot;')}" hreflang="${ar ? 'en' : 'ar'}" aria-label="${ar ? 'Switch to English' : 'التبديل إلى العربية'}">`);
}

async function toArabicHtml(html) {
  const AR = await loadDict();
  let out = html.replace('<html lang="en">', '<html lang="ar" dir="rtl">');

  // <tag data-i18n>plain English text</tag>
  out = out.replace(/<([a-z0-9]+)([^>]*?)\sdata-i18n(?=[\s>])([^>]*)>([^<]*)<\/\1>/gi, (m, tag, a, b, text) => {
    const ar = AR[norm(unesc(text))] || AR[unesc(text)];
    return ar ? `<${tag}${a} data-i18n${b}>${esc(ar)}</${tag}>` : m;
  });

  // <tag data-i18n-html="key">English html</tag> (heading / paragraph level only)
  out = out.replace(/<(h[1-6]|p|span|a|button|label|li)([^>]*?)\sdata-i18n-html="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/gi, (m, tag, a, key, b) => {
    const ar = AR[key];
    return ar ? `<${tag}${a} data-i18n-html="${key}"${b}>${ar}</${tag}>` : m;
  });

  // <meta name="description" content="..." data-i18n-content>
  out = out.replace(/<meta\s([^>]*?)data-i18n-content([^>]*)>/gi, (m) => {
    return m.replace(/content="([^"]*)"/, (mm, v) => {
      const ar = AR[norm(unesc(v))] || AR[unesc(v)];
      return ar ? `content="${esc(ar).replace(/"/g, '&quot;')}"` : mm;
    });
  });

  // box hints and spoken labels: placeholder with data-i18n-placeholder, aria-label with data-i18n-aria
  out = out.replace(/<[a-z0-9]+\s[^<>]*\sdata-i18n-(?:placeholder|aria)(?=[\s/>=])[^<>]*>/gi, (tag) => {
    let next = tag;
    for (const [flag, attr] of [['data-i18n-placeholder', 'placeholder'], ['data-i18n-aria', 'aria-label']]) {
      if (!next.includes(flag)) continue;
      next = next.replace(new RegExp(`(\\s${attr}=")([^"]*)(")`), (m, open, v, close) => {
        const ar = AR[norm(unesc(v))] || AR[unesc(v)];
        return ar ? open + esc(ar).replace(/"/g, '&quot;') + close : m;
      });
    }
    return next;
  });

  // the footer's tagline and copyright line (branding.js writes them in the browser)
  const footer = (re) => { out = out.replace(re, (m, open, text, close) => { const ar = AR[norm(unesc(text))]; return ar ? open + esc(ar) + close : m; }); };
  footer(/(<div class="footer-brand">[\s\S]*?<p>)([^<]*)(<\/p>)/);
  footer(/(<div class="container footer-bottom">\s*<p>)([^<]*)(<\/p>)/);

  return localizeLinksAr(out);
}

// replaces everything INSIDE a <div id="X">...</div>, however deeply nested its current content is:
// counts the opening and closing divs after it to find the true matching close
function replaceContainerContents(html, containerId, innerHtml) {
  const idIdx = html.indexOf(`id="${containerId}"`);
  if (idIdx === -1) return html;
  const tagEnd = html.indexOf('>', idIdx);
  if (tagEnd === -1) return html;
  let depth = 1;
  let i = tagEnd + 1;
  while (depth > 0 && i < html.length) {
    const nextOpen = html.indexOf('<div', i);
    const nextClose = html.indexOf('</div>', i);
    if (nextClose === -1) return html; // malformed: leave untouched rather than corrupt it
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth++;
      i = nextOpen + 4;
    } else {
      depth--;
      i = nextClose + 6;
      if (depth === 0) return html.slice(0, tagEnd + 1) + innerHtml + html.slice(nextClose);
    }
  }
  return html;
}

// The home page texts edited in the admin (hero, the line under "your journey", the call to action),
// written into the page the same way script.js applyContent() does it in the browser, so the first
// HTML already reads like the page a visitor ends up seeing - in Arabic on /ar.
function applyHomeContent(html, content, ar) {
  const c = content || {};
  const pick = (o, k) => (ar && o[k + '_ar']) ? o[k + '_ar'] : o[k];
  const emLast = (s) => {
    const w = String(s || '').trim().split(/\s+/);
    if (w.length < 2) return `<em>${esc(s || '')}</em>`;
    const last = w.pop();
    return `${esc(w.join(' '))} <em>${esc(last)}</em>`;
  };
  let out = html;
  const inner = (re, value) => { out = out.replace(re, (m, open, old, close) => open + value + close); };
  const h = c.hero;
  if (h) {
    const eyebrow = pick(h, 'eyebrow'), a = pick(h, 'titleA'), b = pick(h, 'titleB'), sub = pick(h, 'sub');
    if (eyebrow) inner(/(<p class="hero-eyebrow[^"]*">)([\s\S]*?)(<\/p>)/, esc(String(eyebrow).trim()));
    if (a || b) inner(/(<h1 class="hero-title[^"]*">)([\s\S]*?)(<\/h1>)/, `${esc(a || '')} <span>${esc(b || '')}</span>`);
    if (sub) inner(/(<p class="hero-sub[^"]*">)([\s\S]*?)(<\/p>)/, esc(sub));
  }
  const lead = c.stats && pick(c.stats, 'lead');
  if (lead) inner(/(<p class="journey-lead[^"]*"[^>]*>)([\s\S]*?)(<\/p>)/, esc(lead));
  const cta = c.cta;
  if (cta) {
    out = out.replace(/<div class="cta-text">[\s\S]*?<\/div>/, (block) => {
      let t = block;
      const a = pick(cta, 'titleA'), b = pick(cta, 'titleB'), text = pick(cta, 'text'), button = pick(cta, 'button');
      if (a || b) t = t.replace(/<h2>[\s\S]*?<\/h2>/, () => `<h2>${esc(a || '')}<br/>${emLast(b)}</h2>`);
      if (text) t = t.replace(/<p>[\s\S]*?<\/p>/, () => `<p>${esc(text)}</p>`);
      if (button) t = t.replace(/(<a [^>]*class="btn[^"]*"[^>]*>)[\s\S]*?(<\/a>)/, (m, open, close) => open + esc(button) + close);
      return t;
    });
  }
  return out;
}

// "English text | النص العربي" typed into one field (either order): the part in the page's language,
// as store.js biText() does in the browser. Anything else comes back unchanged.
function oneLanguage(value, isAr) {
  const parts = String(value == null ? '' : value).split(' | ').map(x => x.trim()).filter(Boolean);
  const arabic = (x) => /[؀-ۿ]/.test(x);
  if (parts.length !== 2 || arabic(parts[0]) === arabic(parts[1])) return value;
  return parts.find(x => arabic(x) === isAr);
}

module.exports = { toArabicHtml, localizeLinksAr, setLangSwitch, replaceContainerContents, applyHomeContent, loadDict, oneLanguage };
