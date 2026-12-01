/* ============================================================
   AQAR FACTORY — turning a drawn page into the one that is served
   ------------------------------------------------------------
   Shared by the site build (cf/build.js, every page, ahead of time) and
   by the live render service (cf/serve.js, one page when its row changed),
   so both produce the same HTML. No packages: plain Node.
   ============================================================ */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://www.aqar-factory.com';
const HOST = 'www.aqar-factory.com';
const SHARE_WIDTH = 1200;
const nameOf = (u) => String(u || '').split('/').pop();
const R2_PHOTO = /^https:\/\/pub-[a-z0-9]+\.r2\.dev\/([^?#"'\s]+)$/;
// the same "sizes" values as window.SIZES in data.js
const SIZES = { card: '(max-width: 700px) and (min-resolution: 2.5dppx) 60vw, (max-width: 700px) 85vw, (max-width: 1100px) 46vw, 31vw', half: '(max-width: 800px) 92vw, 46vw', hero: '(max-width: 700px) and (min-resolution: 2.5dppx) 70vw, 100vw', content: '(max-width: 800px) 92vw, 720px' };

// a request for one of the site's own files, answered from this folder; null for anything else
function ownFile(url) {
  const own = url.match(/^https:\/\/(?:www\.)?aqar-factory\.com(\/[^?#]*)?/);
  if (!own || String(own[1] || '').startsWith('/api/')) return null;
  const rel = decodeURIComponent(own[1] || '/').replace(/^\/ar(?=\/|$)/, '') || '/';
  const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
  return file.startsWith(ROOT + path.sep) && fs.existsSync(file) ? new Response(fs.readFileSync(file), { status: 200 }) : new Response('not found', { status: 404 });
}

// runs a Vercel-style handler (api/*.js) and collects its answer
function invoke(handler, url, query) {
  return new Promise((resolve, reject) => {
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(k, v) { headers[k.toLowerCase()] = v; return this; },
      getHeader(k) { return headers[k.toLowerCase()]; },
      status(c) { this.statusCode = c; return this; },
      json(o) { this.end(JSON.stringify(o)); },
      send(b) { this.end(b); },
      end(b) { resolve({ status: this.statusCode, headers, body: b == null ? '' : String(b) }); }
    };
    const req = { method: 'GET', url, query: query || Object.fromEntries(new URL(url, SITE).searchParams), headers: { host: HOST, 'user-agent': 'build' }, socket: {} };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

// data: { manifest: photo -> copy widths, dims: photo -> [w, h] of the largest copy,
// shares: photo -> [w, h] of its 1200-wide JPEG, shareImage: is there an og-default.jpg,
// filters: old filter values -> city / developer pages, filterRedirect: from cf/shared.mjs }
// It is read at the moment of use, so it can be filled or replaced afterwards.
function createFinisher(data) {
  // the same choice window.U (data.js) makes in the browser
  function shownImage(original, width) {
    const m = original.match(/^https:\/\/pub-[a-z0-9]+\.r2\.dev\/([^?#]+)$/);
    const have = m && data.manifest[m[1]];
    if (!have) return original;
    return `/_img/${m[1]}-${have.find(s => s >= width * 0.88) || have[have.length - 1]}.webp`;
  }
  // width and height attributes for the copy shown, so the browser keeps its space while it loads
  function sizeOf(name, src) {
    const d = data.dims[name];
    const copy = Number((src.match(/-(\d+)\.webp$/) || [])[1]);
    if (!d || !copy) return '';
    const w = Math.min(copy, d[0]);
    return ` width="${w}" height="${Math.round(d[1] * w / d[0])}"`;
  }
  // og:image / twitter:image: the 1200-wide copy on this site instead of the large original
  function finishShareTags(html) {
    return html.replace(/<meta (property="og:image"|name="twitter:image") content="(https:\/\/pub-[a-z0-9]+\.r2\.dev\/[^"]+)"\s*\/?>/g, (tag, which, url) => {
      const name = nameOf(url);
      const s = data.shares[name];
      if (!s) return tag;
      const meta = `<meta ${which} content="${SITE}/_img/${name}-${SHARE_WIDTH}.jpg">`;
      return which.includes('og:') ? `${meta}\n<meta property="og:image:width" content="${s[0]}">\n<meta property="og:image:height" content="${s[1]}">` : meta;
    });
  }
  const srcsetOf = (name) => (data.manifest[name] && data.manifest[name].length > 1 ? data.manifest[name].map(s => `/_img/${name}-${s}.webp ${s}w`).join(', ') : '');

  // the photos written into the page by the server: the copies on this site's domain instead of the
  // large originals, with srcset so a phone gets a phone-sized one. Crawler pages and structured data
  // get full addresses. (Data inlined for the scripts keeps the original address.)
  function finishImages(html, crawler) {
    const full = (u) => (u.startsWith('/') ? SITE + u : u);
    let out = html.replace(/<img\b[^>]*>/g, (raw) => {
      // data-dim marks a picture that gets width and height here ("content": inside admin text)
      const marked = raw.match(/\sdata-dim(?:="([^"]*)")?/);
      const tag = marked ? raw.replace(marked[0], '') : raw;
      const found = tag.match(/\ssrc="([^"]*)"/);
      if (!found) return tag;
      let src = found[1];
      const name = (src.match(R2_PHOTO) || [])[1] || (src.match(/^\/_img\/(.+)-\d+\.webp$/) || [])[1];
      if (!name || !data.manifest[name]) return tag;
      const kind = marked && marked[1] === 'content' ? 'content' : /class="[^"]*hero-slide/.test(tag) || /\swidth="1600"/.test(tag) ? 'hero' : /class="[^"]*city-card-img/.test(tag) ? 'half' : 'card';
      if (R2_PHOTO.test(src)) src = shownImage(src, kind === 'hero' ? 1600 : kind === 'content' && !crawler ? 1200 : 960);
      let next = tag.replace(found[0], () => ` src="${crawler ? full(src) : src}"`);
      if (marked && !/\swidth=/.test(tag)) next = next.replace('<img', () => `<img${sizeOf(name, src)}`);
      // crawler pages take srcset only on pictures whose size the stylesheet sets (the home page's hero
      // and cards): on any other picture there, "sizes" would change how large it is drawn
      const set = (!crawler || /class="[^"]*(hero-slide|pg-slide|city-card-img)/.test(tag)) && !/\ssrcset=/.test(tag) && srcsetOf(name);
      if (set) next = next.replace('<img', () => `<img srcset="${crawler ? set.split(', ').map(full).join(', ') : set}" sizes="${SIZES[kind]}"`);
      return next;
    });
    out = out.replace(/url\((['"]?|&#39;)(https:\/\/pub-[a-z0-9]+\.r2\.dev\/[^'")&]+)(\1)\)/g, (m, q, u) => `url(${q}${shownImage(u, 960)}${q})`);
    out = out.replace(/(<script type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/g,
      (m, open, body, close) => open + body.replace(/https:\/\/pub-[a-z0-9]+\.r2\.dev\/[^"\\\s]+/g, (u) => full(shownImage(u, 1600))) + close);
    // the first hero photo starts loading with the page itself, before any script
    const hero = out.match(/<img\b[^>]*class="hero-slide active"[^>]*>/);
    if (hero) {
      const src = (hero[0].match(/\ssrc="([^"]*)"/) || [])[1];
      const set = (hero[0].match(/\ssrcset="([^"]*)"/) || [])[1];
      if (src) out = out.replace(/<meta name="viewport"[^>]*>/, (m) => `${m}\n<link rel="preload" as="image" fetchpriority="high" href="${src}"${set ? ` imagesrcset="${set}" imagesizes="${SIZES.hero}"` : ''}>`);
    }
    return out;
  }

  // pages that ask for it start loading their text font together with the page, so lines do not re-wrap
  // later: "preload-arabic-fonts" (the blog) on the Arabic page only, "preload-fonts" (the project, unit
  // and article pages) in either language
  const preloadFonts = (...names) => names.map(n => `<link rel="preload" as="font" type="font/woff2" href="/fonts/${n}.woff2" crossorigin>`).join('\n');
  const withFonts = (html) => (/<html lang="ar"/.test(html)
    ? html.replace(/<meta name="preload-(?:arabic-)?fonts">/, () => preloadFonts('cairo-arabic', 'cairo-latin'))
    : html.replace('<meta name="preload-fonts">', () => preloadFonts('hanken-grotesk-latin')));

  // pages without a picture of their own share the logo on white (made by the build)
  function withShareImage(html) {
    if (!data.shareImage || /property="og:image"/.test(html) || !html.includes('</head>')) return html;
    const src = `${SITE}/og-default.jpg`;
    return html.replace(/<meta name="twitter:card" content="summary">/, '<meta name="twitter:card" content="summary_large_image">')
      .replace('</head>', () => `<meta property="og:image" content="${src}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:image" content="${src}">\n</head>`);
  }

  // links typed in the admin in the old filter form are written as the page's own address
  function withNewAddresses(html) {
    if (!data.filters || !data.filterRedirect) return html;
    return html.replace(/(<a\b[^>]*?\shref=")([^"]*projects\.html\?[^"]*)(")/g, (all, before, href, after) => {
      let url;
      try { url = new URL(href.replace(/&amp;/g, '&'), SITE + '/'); } catch (_) { return all; }
      if (url.hostname.replace(/^www\./, '') !== HOST.replace(/^www\./, '')) return all;
      const to = data.filterRedirect(url.pathname, url.searchParams, data.filters);
      return to ? before + (/^https?:/.test(href) ? SITE : '') + to.replace(/&/g, '&amp;') + url.hash + after : all;
    });
  }

  function finishHtml(html, crawler = false) {
    const resolved = html
      // server-built addresses of Vercel's resizer -> the copy made by the build (or the original)
      .replace(/\/api\/img\?u=([^"'&\s)]+)(?:&amp;|&)w=(\d+)/g, (m, u, w) => shownImage(decodeURIComponent(u), Number(w)));
    return withFonts(withShareImage(finishShareTags(finishImages(withNewAddresses(resolved), crawler))))
      .replace(/<script src="data\.js"><\/script>/, '<script src="/_img/manifest.js"></script>\n<script src="data.js"></script>')
      // pages that draw admin content need the shapes of its photos
      .replace(/<script src="blocks-render\.js"><\/script>/, '<script src="/_img/dims.js"></script>\n<script src="blocks-render.js"></script>')
      // lists inlined with the page are only for the first paint: store.js fetches the current ones
      .replace(/<script src="store\.js"><\/script>/, (m) => (html.includes('window.__PRELOAD=') ? '<script>window.__PRELOAD_STATIC=1;</script>\n' : '') + m);
  }

  return { finishHtml, shownImage };
}

module.exports = { ROOT, SITE, HOST, SHARE_WIDTH, nameOf, ownFile, invoke, createFinisher };
