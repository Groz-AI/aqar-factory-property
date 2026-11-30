/* ============================================================
   AQAR FACTORY — static build for Cloudflare Pages
   ------------------------------------------------------------
   npm run build:cf   ->   dist/

   Renders every page once, with the same server code Vercel ran on each
   visit (api/*.js), so no page costs any server CPU afterwards:
     dist/_p/<hash>   the visitor version      dist/_b/<hash>  the crawler version
     dist/_t/*        templates for items created after the build
     dist/_img/*      resized WebP copies of the photos (+ manifest.js)
     sitemap.xml, robots.txt, the static files, redirects (cf/generated.json)

   Settings (environment):
     IMAGES=0            skip the photo copies (pages then use the originals)
     IMAGES=40           only the first 40 photos (for a local test)
     IMAGE_MINUTES=6     stop making new copies after this long (the whole build must end within 20 min)
     IMAGE_CACHE_URL     the live site (https://...); copies it already has are taken from there
     PAGES=30            only the first 30 detail pages (for a local test)
   ============================================================ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'dist');
const SITE = 'https://www.aqar-factory.com';
const HOST = 'www.aqar-factory.com';
const config = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8');
const SUPA = config.match(/url:\s*"([^"]+)"/)[1];
const KEY = config.match(/anonKey:\s*"([^"]+)"/)[1];
const R2_RE = /https:\/\/pub-[a-z0-9]+\.r2\.dev\/[^"'\\\s)<>]+/g;
const started = Date.now();
const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(0)}s]`, ...a);

/* ---------- network: the site's own files come from this folder, database reads are cached ---------- */
const realFetch = global.fetch;
const memo = new Map();
async function netFetch(url, opts) {
  for (let i = 0; ; i++) {
    try {
      const r = await realFetch(url, { ...opts, signal: AbortSignal.timeout(45000) });
      if (r.status >= 500 && i < 4) throw new Error('status ' + r.status);
      return r;
    } catch (e) {
      if (i >= 4) throw e;
      await new Promise(ok => setTimeout(ok, 800 * (i + 1)));
    }
  }
}
global.fetch = async (input, opts = {}) => {
  const url = String((input && input.url) || input);
  const own = url.match(/^https:\/\/(?:www\.)?aqar-factory\.com(\/[^?#]*)?/);
  if (own && !String(own[1] || '').startsWith('/api/')) {
    const rel = decodeURIComponent(own[1] || '/').replace(/^\/ar(?=\/|$)/, '') || '/';
    const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
    return fs.existsSync(file) ? new Response(fs.readFileSync(file), { status: 200 }) : new Response('not found', { status: 404 });
  }
  if (!url.startsWith(SUPA) || (opts.method && opts.method !== 'GET')) return netFetch(url, opts);
  const id = url + JSON.stringify(opts.headers || {});
  if (!memo.has(id)) {
    memo.set(id, netFetch(url, opts).then(async (r) => ({ status: r.status, headers: [...r.headers], body: Buffer.from(await r.arrayBuffer()) })));
  }
  let saved;
  try { saved = await memo.get(id); } catch (e) { memo.delete(id); throw e; }
  const headers = saved.headers.filter(([k]) => !/^(content-encoding|content-length|transfer-encoding)$/i.test(k));
  return new Response(saved.status === 204 ? null : saved.body, { status: saved.status, headers });
};

async function rows(table, query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const r = await global.fetch(`${SUPA}/rest/v1/${table}?${query}&limit=1000&offset=${from}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
    if (!r.ok) throw new Error(`${table}: HTTP ${r.status}`);
    const page = await r.json();
    out.push(...page);
    if (page.length < 1000) return out;
  }
}
const optional = (p) => p.catch((e) => { log('skipped:', e.message); return []; });

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

/* ---------- run a Vercel handler and collect its answer ---------- */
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

/* ---------- files ---------- */
function write(rel, data) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}
const keyOf = (p) => crypto.createHash('sha1').update(p, 'utf8').digest('hex');
const normalize = (p) => (p.length > 1 ? p.replace(/\/+$/, '') : p);

/* ---------- photos: resized copies made once, here ---------- */
const manifest = {};
const dims = {};     // photo -> [width, height] of its largest copy: pages reserve the space it will take
const shares = {};   // photo -> [width, height] of its 1200-wide JPEG, the picture link previews show
const SHARE_WIDTH = 1200;
const nameOf = (u) => String(u || '').split('/').pop();
// the photos placed inside admin content (their shapes are sent to the browser in _img/dims.js)
const CONTENT_FIELDS = ['about_blocks', 'about_blocks_ar', 'description_blocks', 'description_blocks_ar', 'blocks', 'blocks_ar'];
const contentPhotos = new Set();
// the photos a detail page offers as its share picture
const sharePhotos = new Set();
// the large photos' 960-wide copy: its own number, so earlier (heavier) copies are not reused
const HERO_PHONE = 961;
function wantedSizes(table, key) {
  // the company logo is drawn small in every header; developer logos also appear as tiny badges on cards
  if (/logo/i.test(key)) return table === 'content_blocks' ? [160, 320] : [96, 320];
  // 640 for phones, 960 for cards, 1600 for large photos (the pages pick with srcset)
  if (table === 'cities') return [640, 960, 1600];
  if (/consultant|unit_types|avatar/i.test(key)) return [320, 960];
  return [640, 960, 1600];
}
function collectImages(table, value, key, found) {
  if (typeof value === 'string') {
    for (const u of value.match(R2_RE) || []) {
      if (!found.has(u)) found.set(u, new Set());
      wantedSizes(table, key).forEach(s => found.get(u).add(s));
    }
  } else if (Array.isArray(value)) value.forEach(v => collectImages(table, v, key, found));
  else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => collectImages(table, v, key === 'gallery' ? key : k, found));
}
async function buildImages() {
  const setting = process.env.IMAGES === undefined ? Infinity : Number(process.env.IMAGES);
  const found = new Map();
  for (const table of ['projects', 'units', 'cities', 'developers', 'blog_posts', 'market_updates']) {
    (await optional(rows(table, 'select=*&published=eq.true'))).forEach(r => {
      collectImages(table, r, '', found);
      CONTENT_FIELDS.forEach(f => (JSON.stringify(r[f] || '').match(R2_RE) || []).forEach(u => contentPhotos.add(nameOf(u))));
      const own = table === 'market_updates' ? JSON.stringify(r) : JSON.stringify([r.cover, r.gallery && r.gallery[0]]);
      if (table !== 'cities' && table !== 'developers') (own.match(R2_RE) || []).forEach(u => sharePhotos.add(nameOf(u)));
    });
  }
  for (const table of ['content_blocks', 'settings', 'site_settings', 'testimonials']) {
    (await optional(rows(table, 'select=*'))).forEach(r => collectImages(table, r, '', found));
  }
  // the brand logo sits in the page headers
  for (const m of fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(R2_RE) || []) { if (!found.has(m)) found.set(m, new Set([320])); }
  // the home page's large photos (the cities' pictures and the admin's hero pictures) are drawn
  // behind a tint, so their phone-sized copy is compressed harder
  const large = new Map();
  for (const r of await optional(rows('cities', 'select=*&published=eq.true'))) collectImages('cities', r.image || '', 'image', large);
  for (const r of await optional(rows('content_blocks', 'select=*'))) if (r.key === 'hero') collectImages('content_blocks', (r.value && r.value.images) || [], 'images', large);
  // (the call-to-action photo at the foot of the home page sits under a tint too)
  for (const m of fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/class="cta-img" style="background-image:url\('\/api\/img\?u=([^&']+)/g)) large.set(decodeURIComponent(m[1]), null);
  // (and the blog's banner photo, for the phone copy blog.html asks for)
  for (const m of fs.readFileSync(path.join(ROOT, 'blog.html'), 'utf8').matchAll(/--bg-phone:url\('\/api\/img\?u=([^&']+)/g)) {
    const u = decodeURIComponent(m[1]);
    large.set(u, null);
    if (!found.has(u)) found.set(u, new Set([960, 1600]));
  }
  for (const u of large.keys()) { const s = found.get(u); if (s && s.delete(960)) s.add(HERO_PHONE); }
  const list = [...found.entries()].filter(([u]) => /\.(jpe?g|jfif|png|webp|avif)$/i.test(u))
    .sort((a, b) => Number(large.has(b[0])) - Number(large.has(a[0])))   // those first, in case time runs out
    .slice(0, setting);
  log(`photos: ${found.size} found, making copies of ${list.length}`);
  if (!list.length) return;
  const sharp = require('sharp');
  sharp.concurrency(1);
  const cacheDir = path.join(ROOT, 'node_modules', '.cache', 'cf-img');
  fs.mkdirSync(cacheDir, { recursive: true });
  const deadline = Date.now() + Number(process.env.IMAGE_MINUTES || 6) * 60000;
  let made = 0, failed = 0, late = 0, reused = 0;
  // on Cloudflare: take copies from whichever address already serves this build's photos
  const candidates = process.env.IMAGE_CACHE_URL ? [process.env.IMAGE_CACHE_URL]
    : process.env.CF_PAGES ? ['https://aqar-factory.pages.dev', 'https://www.aqar-factory.com'] : [];
  let live = '';
  for (const c of candidates) {
    const base = c.replace(/\/+$/, '');
    try { const r = await realFetch(base + '/_img/manifest.js', { signal: AbortSignal.timeout(15000) }); if (r.status === 200 && (await r.text()).startsWith('window.__IMG=')) { live = base; break; } } catch (_) { /* try the next */ }
  }
  log(live ? `photo copies can be reused from ${live}` : 'no earlier photo copies to reuse');
  // a copy the live site already has is downloaded instead of being made again (much smaller than the original)
  async function fromLive(name, s, file) {
    if (!live) return false;
    try {
      const r = await realFetch(`${live}/_img/${encodeURIComponent(name)}-${s}.webp`, { signal: AbortSignal.timeout(20000) });
      if (r.status !== 200 || !/webp/.test(r.headers.get('content-type') || '')) return false;
      fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
      reused++;
      return true;
    } catch (_) { return false; }
  }
  // a JPEG about 1200 wide for link previews (WhatsApp, Facebook, X), kept small enough for them
  async function buildSharePhoto(name, source) {
    const file = path.join(cacheDir, `${name}-share.jpg`);
    try {
      if (!fs.existsSync(file)) {
        const earlier = live && await realFetch(`${live}/_img/${encodeURIComponent(name)}-${SHARE_WIDTH}.jpg`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
        if (earlier && earlier.status === 200 && /jpeg/.test(earlier.headers.get('content-type') || '')) fs.writeFileSync(file, Buffer.from(await earlier.arrayBuffer()));
        else {
          const make = (quality) => sharp(source).resize({ width: SHARE_WIDTH, withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality, mozjpeg: true }).toBuffer();
          let out = await make(80);
          if (out.length > 290 * 1024) out = await make(62);
          fs.writeFileSync(file, out);
        }
      }
      const data = fs.readFileSync(file);
      const m = await sharp(data).metadata();
      write(`_img/${name}-${SHARE_WIDTH}.jpg`, data);
      shares[name] = [m.width, m.height];
    } catch (e) { log('share photo not made: ' + name + ' ' + e.message); }
  }
  await pool(list, 8, async ([url, sizes]) => {
    const name = url.split('/').pop();
    const wanted = [...sizes].sort((a, b) => a - b);
    const missing = [];
    for (const s of wanted) {
      const file = path.join(cacheDir, `${name}-${s}.webp`);
      if (!fs.existsSync(file) && !(await fromLive(name, s, file))) missing.push(s);
    }
    // out of time: publish the sizes that exist already; the rest are made by a later build
    const overdue = missing.length > 0 && Date.now() > deadline;
    if (overdue) late++;
    const copy = (s) => path.join(cacheDir, `${name}-${s}.webp`);
    try {
      let input = null;
      if (missing.length && !overdue) {
        // a larger copy that is already here is a good enough source, and much smaller to read
        const larger = wanted.find(s => s >= Math.max(...missing) && fs.existsSync(copy(s)));
        if (larger) input = fs.readFileSync(copy(larger));
        else {
          const r = await netFetch(url, {});
          if (!r.ok) throw new Error('HTTP ' + r.status);
          input = Buffer.from(await r.arrayBuffer());
        }
      }
      const done = [];
      for (const s of wanted) {
        if (!fs.existsSync(copy(s))) {
          if (overdue) continue;
          const out = await sharp(input, { failOn: 'none' }).rotate().resize({ width: s, withoutEnlargement: true }).webp({ quality: s === HERO_PHONE ? 58 : 78, alphaQuality: 90 }).toBuffer();
          fs.writeFileSync(copy(s), out);
        }
        write(`_img/${name}-${s}.webp`, fs.readFileSync(copy(s)));
        done.push(s);
      }
      if (done.length) {
        manifest[name] = done;
        const largest = copy(done[done.length - 1]);
        const m = await sharp(largest).metadata();
        if (m.width && m.height) dims[name] = [m.width, m.height];
        if (sharePhotos.has(name)) await buildSharePhoto(name, largest);
      }
      if (++made % 200 === 0) log(`photos ${made}/${list.length}`);
    } catch (e) { failed++; }
  });
  log(`photos: ${made} done (${reused} copies reused from the live site), ${failed} failed, ${late} with sizes left for a later build`);
}
// the same choice window.U (data.js) makes in the browser
function shownImage(original, width) {
  const m = original.match(/^https:\/\/pub-[a-z0-9]+\.r2\.dev\/([^?#]+)$/);
  const have = m && manifest[m[1]];
  if (!have) return original;
  return `/_img/${m[1]}-${have.find(s => s >= width * 0.88) || have[have.length - 1]}.webp`;
}
const R2_PHOTO = /^https:\/\/pub-[a-z0-9]+\.r2\.dev\/([^?#"'\s]+)$/;
// the same "sizes" values as window.SIZES in data.js
const SIZES = { card: '(max-width: 700px) and (min-resolution: 2.5dppx) 60vw, (max-width: 700px) 85vw, (max-width: 1100px) 46vw, 31vw', half: '(max-width: 800px) 92vw, 46vw', hero: '(max-width: 700px) and (min-resolution: 2.5dppx) 70vw, 100vw', content: '(max-width: 800px) 92vw, 720px' };
// width and height attributes for the copy shown, so the browser keeps its space while it loads
function sizeOf(name, src) {
  const d = dims[name];
  const copy = Number((src.match(/-(\d+)\.webp$/) || [])[1]);
  if (!d || !copy) return '';
  const w = Math.min(copy, d[0]);
  return ` width="${w}" height="${Math.round(d[1] * w / d[0])}"`;
}
// og:image / twitter:image: the 1200-wide copy on this site instead of the large original
function finishShareTags(html) {
  return html.replace(/<meta (property="og:image"|name="twitter:image") content="(https:\/\/pub-[a-z0-9]+\.r2\.dev\/[^"]+)"\s*\/?>/g, (tag, which, url) => {
    const name = nameOf(url);
    const s = shares[name];
    if (!s) return tag;
    const meta = `<meta ${which} content="${SITE}/_img/${name}-${SHARE_WIDTH}.jpg">`;
    return which.includes('og:') ? `${meta}\n<meta property="og:image:width" content="${s[0]}">\n<meta property="og:image:height" content="${s[1]}">` : meta;
  });
}
const srcsetOf = (name) => (manifest[name] && manifest[name].length > 1 ? manifest[name].map(s => `/_img/${name}-${s}.webp ${s}w`).join(', ') : '');

// the photos written into the page by the server: the copies on this site's domain instead of the
// large originals, with srcset so a phone gets a phone-sized one. Crawler pages and structured data
// get full addresses. (Data inlined for the scripts and share images keep the original address.)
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
    if (!name || !manifest[name]) return tag;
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
function finishHtml(html, crawler = false) {
  const resolved = html
    // server-built addresses of Vercel's resizer -> the copy made above (or the original)
    .replace(/\/api\/img\?u=([^"'&\s)]+)(?:&amp;|&)w=(\d+)/g, (m, u, w) => shownImage(decodeURIComponent(u), Number(w)));
  return withFonts(withShareImage(finishShareTags(finishImages(withNewAddresses(resolved), crawler))))
    .replace(/<script src="data\.js"><\/script>/, '<script src="/_img/manifest.js"></script>\n<script src="data.js"></script>')
    // pages that draw admin content need the shapes of its photos
    .replace(/<script src="blocks-render\.js"><\/script>/, '<script src="/_img/dims.js"></script>\n<script src="blocks-render.js"></script>')
    // lists inlined at build time are only for the first paint: store.js fetches the current ones
    .replace(/<script src="store\.js"><\/script>/, (m) => (html.includes('window.__PRELOAD=') ? '<script>window.__PRELOAD_STATIC=1;</script>\n' : '') + m);
}

/* ---------- the share picture for pages without one: the logo on white, 1200x630 ---------- */
let shareImage = false;
async function buildShareImage() {
  try {
    const block = (await rows('content_blocks', 'select=value&key=eq.company'))[0];
    const logo = block && block.value && block.value.logo;
    if (!logo || !/^https:\/\//.test(logo)) return;
    const r = await netFetch(logo, {});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const sharp = require('sharp');
    const mark = await sharp(Buffer.from(await r.arrayBuffer())).resize({ width: 640, height: 420, fit: 'inside' }).toBuffer();
    const bar = await sharp({ create: { width: 1200, height: 14, channels: 3, background: '#d81b52' } }).png().toBuffer();
    const out = await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#ffffff' } })
      .composite([{ input: mark, gravity: 'centre' }, { input: bar, left: 0, top: 616 }]).jpeg({ quality: 86 }).toBuffer();
    write('og-default.jpg', out);
    shareImage = true;
  } catch (e) { log('share picture not made: ' + e.message); }
}
function withShareImage(html) {
  if (!shareImage || /property="og:image"/.test(html) || !html.includes('</head>')) return html;
  const src = `${SITE}/og-default.jpg`;
  return html.replace(/<meta name="twitter:card" content="summary">/, '<meta name="twitter:card" content="summary_large_image">')
    .replace('</head>', () => `<meta property="og:image" content="${src}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:image" content="${src}">\n</head>`);
}

/* ---------- static files ---------- */
async function copyStatic() {
  const esbuild = require('esbuild');
  const asset = /\.(html|js|css|png|jpe?g|ico|svg|webp|txt|webmanifest)$/i;
  const skip = new Set(['middleware.js']);
  const files = fs.readdirSync(ROOT).filter(f => fs.statSync(path.join(ROOT, f)).isFile() && asset.test(f) && !skip.has(f));
  for (const f of fs.readdirSync(path.join(ROOT, 'admin'))) files.push('admin/' + f);
  for (const f of fs.readdirSync(path.join(ROOT, 'fonts'))) files.push('fonts/' + f);   // styles.css asks for /fonts/…
  const minified = new Set(['ai-widget', 'blocks-render', 'blog-post', 'blog', 'branding', 'card-contact', 'cities', 'data', 'developers', 'market-update',
    'newsletter', 'project', 'projects', 'script', 'smart-search', 'store', 'unit', 'units', 'whatsapp-widget'].map(n => n + '.js').concat(['styles.css', 'pages.css']));
  for (const f of files) {
    let data = fs.readFileSync(path.join(ROOT, f));
    if (minified.has(f)) {
      data = (await esbuild.transform(data.toString('utf8'), { loader: f.endsWith('.css') ? 'css' : 'js', minify: true, charset: 'utf8' })).code;
    } else if (f.endsWith('.html') && !f.startsWith('admin/')) data = finishHtml(data.toString('utf8'));
    write(f, data);
    // pages under /ar/ ask for their files with relative addresses (ar/styles.css)
    if (!f.endsWith('.html') && !f.includes('/')) write('ar/' + f, data);
  }
  log(`static files: ${files.length}`);
}

// the same comparison rule as filterKey in cf/shared.mjs
const filterKey = (v) => String(v || '').toLowerCase().replace(/[-_,\s]+/g, ' ').trim();
// old filter addresses (/projects.html?city=New%20Capital) -> the city / developer page that exists
// for the value, matched by name, Arabic name or address, ignoring case and dashes
function filterPages(SchemaHelpers, cities, developers, projects) {
  const maps = { city: {}, developer: {} };
  for (const [kind, list] of [['city', cities], ['developer', developers]]) {
    for (const e of list) {
      // a city without projects has no page
      if (kind === 'city' && !SchemaHelpers.entityProjects(kind, e, projects).length) continue;
      const slug = SchemaHelpers.entityUrlSlug(e);
      for (const value of [e.name, e.name_ar, slug]) { const k = filterKey(value); if (k && !maps[kind][k]) maps[kind][k] = slug; }
    }
  }
  // "New Cairo" has no page of its own: its page is the 5th Settlement's
  const fifth = maps.city['5th settlement'];
  if (fifth) for (const k of ['new cairo', 'القاهرة الجديدة']) if (!maps.city[k]) maps.city[k] = fifth;
  return maps;
}
// links typed in the admin in the old filter form are written as the page's own address
// (set up in main, once the cities and developers are known)
let withNewAddresses = (html) => html;
function addressRewriter(filterRedirect, filters) {
  return (html) => html.replace(/(<a\b[^>]*?\shref=")([^"]*projects\.html\?[^"]*)(")/g, (all, before, href, after) => {
    let url;
    try { url = new URL(href.replace(/&amp;/g, '&'), SITE + '/'); } catch (_) { return all; }
    if (url.hostname.replace(/^www\./, '') !== HOST.replace(/^www\./, '')) return all;
    const to = filterRedirect(url.pathname, url.searchParams, filters);
    return to ? before + (/^https?:/.test(href) ? SITE : '') + to.replace(/&/g, '&amp;') + url.hash + after : all;
  });
}

/* ---------- main ---------- */
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  const [projects, units, posts, cities, developers] = await Promise.all([
    rows('projects', 'select=slug,slug_ar&published=eq.true'), rows('units', 'select=slug,slug_ar&published=eq.true'),
    rows('blog_posts', 'select=slug&published=eq.true'), rows('cities', 'select=*&published=eq.true'), rows('developers', 'select=*&published=eq.true')
  ]);
  const updates = await optional(rows('market_updates', 'select=slug&published=eq.true'));
  const allProjects = await rows('projects', 'select=city,city_id,developer,developer_id&published=eq.true');
  const renames = await optional(rows('slug_redirects', 'select=table_name,old_slug,row_id'));
  // never publish an empty site because the database could not be read
  if (!projects.length || !units.length) throw new Error('the database returned no projects / units — build stopped');
  log(`rows: ${projects.length} projects, ${units.length} units, ${posts.length} posts, ${cities.length} cities, ${developers.length} developers, ${updates.length} updates`);

  const SchemaHelpers = require(path.join(ROOT, 'schema-helpers.js'));
  const filters = filterPages(SchemaHelpers, cities, developers, allProjects);
  const { filterRedirect } = await import(require('url').pathToFileURL(path.join(__dirname, 'shared.mjs')).href);
  withNewAddresses = addressRewriter(filterRedirect, filters);

  await buildImages();
  await buildShareImage();
  // the photo copies, and the old filter values -> pages (for content the scripts draw)
  write('_img/manifest.js', `window.__IMG=${JSON.stringify(manifest)};\nwindow.__FILTERS=${JSON.stringify(filters)};\n`);
  // height of each content photo per 1000 of width (blocks-render.js)
  const heights = Object.fromEntries([...contentPhotos].filter(n => dims[n]).map(n => [n, Math.round(1000 * dims[n][1] / dims[n][0])]));
  write('_img/dims.js', `window.__IMGH=${JSON.stringify(heights)};\n`);
  log(`photo shapes: ${Object.keys(heights).length} of ${contentPhotos.size} content photos, ${Object.keys(shares).length} share photos`);
  await copyStatic();

  const api = (n) => require(path.join(ROOT, 'api', n + '.js'));
  const botRender = api('bot-render'), preload = api('preload'), landing = api('landing'), market = api('market-update');
  const redirects = {};
  const failures = [];
  let pages = 0;

  const toPath = (location) => {
    const u = new URL(location, SITE);
    return u.pathname + u.search;
  };
  // renders one address and stores it; a redirect answer becomes a redirect rule
  async function page(address, variant, handler, url, query) {
    let r;
    for (let i = 0; i < 3; i++) {
      try { r = await invoke(handler, url, query); } catch (e) { r = { status: 599, body: e.message, headers: {} }; }
      if (r.status < 500) break;
      await new Promise(ok => setTimeout(ok, 1500 * (i + 1)));
    }
    const p = normalize(address);
    if (r.status === 200) {
      const html = finishHtml(r.body, variant.length === 1 && variant[0] === '_b');
      for (const v of variant) write(`${v}/${keyOf(p)}.html`, html);
      pages++;
      return html;
    }
    if (r.status >= 300 && r.status < 400 && r.headers.location) {
      const to = toPath(r.headers.location);
      if (decodeURIComponent(to.split('?')[0]) !== p) redirects[p] = to;
    } else if (r.status !== 404) failures.push(`${r.status} ${p}`);
    return null;
  }

  // 1. list pages and text pages, English and Arabic
  const staticPages = ['/', '/projects.html', '/units.html', '/cities.html', '/developers.html', '/blog.html', '/about.html', '/contact.html', '/privacy.html', '/terms.html'];
  await pool(staticPages.flatMap(p => [[p, 'en'], [p, 'ar']]), 4, async ([p, lang]) => {
    const address = lang === 'ar' ? (p === '/' ? '/ar' : '/ar' + p) : p;
    const visitor = await page(address, ['_p'], preload, '/api/preload', { page: p, lang: lang === 'ar' ? 'ar' : undefined });
    await page(address, ['_b'], botRender, `/api/bot-render?mode=static&page=${encodeURIComponent(p)}&lang=${lang}`);
    // also as a plain file, in case the router is ever bypassed (Pages "fail open")
    if (visitor) write(p === '/' ? (lang === 'ar' ? 'ar/index.html' : 'index.html') : address.slice(1), visitor);
  });
  log('list and text pages done');

  // 2. project / unit / article pages
  const limit = Number(process.env.PAGES || Infinity);
  const details = [];
  const add = (kind, slug, slugAr) => {
    if (!slug) return;
    const ar = slugAr || slug;
    details.push([kind, slug, 'en'], [kind, ar, 'ar']);
    // the other spelling of the address answers with a redirect: collect it
    if (ar !== slug) details.push([kind, ar, 'en'], [kind, slug, 'ar']);
  };
  projects.slice(0, limit).forEach(r => add('project', r.slug, r.slug_ar));
  units.slice(0, limit).forEach(r => add('unit', r.slug, r.slug_ar));
  posts.slice(0, limit).forEach(r => add('blog', r.slug));
  const kindTable = { projects: 'project', units: 'unit', blog_posts: 'blog' };
  renames.forEach(r => { if (kindTable[r.table_name] && limit === Infinity) details.push([kindTable[r.table_name], r.old_slug, 'en'], [kindTable[r.table_name], r.old_slug, 'ar']); });
  let done = 0;
  await pool(details, 8, async ([kind, slug, lang]) => {
    const address = `${lang === 'ar' ? '/ar' : ''}/${kind}/${slug}`;
    const q = `/api/bot-render?mode=detail&kind=${kind}&slug=${encodeURIComponent(slug)}&lang=${lang}`;
    const html = await page(address, ['_p'], botRender, q + '&shell=1');
    if (html) await page(address, ['_b'], botRender, q + '&rich=1');
    if (++done % 200 === 0) log(`detail pages ${done}/${details.length}`);
  });
  log('project, unit and article pages done');

  // 3. city and developer pages
  const landings = [];
  for (const [kind, list, table] of [['city', cities, 'cities'], ['developer', developers, 'developers']]) {
    list.forEach(e => { const s = SchemaHelpers.entityUrlSlug(e); if (s) landings.push([kind, s]); });
    renames.filter(r => r.table_name === table).forEach(r => landings.push([kind, r.old_slug]));
  }
  await pool(landings.slice(0, limit === Infinity ? Infinity : limit * 2).flatMap(([k, s]) => [[k, s, 'en'], [k, s, 'ar']]), 6, async ([kind, slug, lang]) => {
    await page(`${lang === 'ar' ? '/ar' : ''}/${kind}/${slug}`, ['_p'], landing, '/api/landing', { kind, slug, lang: lang === 'ar' ? 'ar' : undefined });
  });
  log('city and developer pages done');

  // 4. Track Your Project pages
  await pool([''].concat(updates.map(u => u.slug)).flatMap(s => [[s, 'en'], [s, 'ar']]), 4, async ([slug, lang]) => {
    await page(`${lang === 'ar' ? '/ar' : ''}/market_update${slug ? '/' + slug : ''}`, ['_p'], market, '/api/market-update', { slug: slug || undefined, lang: lang === 'ar' ? 'ar' : undefined });
  });
  log('market update pages done');

  // 5. sitemap and robots
  for (const [file, name] of [['sitemap.xml', 'sitemap'], ['robots.txt', 'robots']]) {
    const r = await invoke(api(name), '/' + file, {});
    if (r.status !== 200) throw new Error(`${file}: HTTP ${r.status}`);
    write(file, r.body);
  }

  // 6. templates for things created after this build
  const { toArabicHtml } = require(path.join(ROOT, 'api', '_i18n-server.js'));
  for (const [kind, file] of [['project', 'project.html'], ['unit', 'unit.html'], ['blog', 'blog-post.html']]) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8').replace('<head>', '<head>\n<base href="/">');
    write(`_t/${kind}.html`, finishHtml(src));
    write(`_t/ar-${kind}.html`, finishHtml(await toArabicHtml(src)));
  }

  // 7. redirects: the ones in vercel.json and middleware.js
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const permanent = []; // answered with 308, as the previous host did
  (vercel.redirects || []).filter(r => !r.has && !r.source.includes(':')).forEach(r => { redirects[r.source] = r.destination; permanent.push(r.source); });
  const mw = fs.readFileSync(path.join(ROOT, 'middleware.js'), 'utf8');
  const start = mw.indexOf('const RENAMED = {');
  const end = mw.indexOf('\n  };', start);
  if (start < 0 || end < 0) throw new Error('RENAMED list not found in middleware.js');
  const renamed = vm.runInNewContext('(' + mw.slice(start + 'const RENAMED = '.length, end + 4) + ')');
  Object.entries(renamed).forEach(([from, to]) => {
    redirects['/' + from] = encodeURI(to);
    redirects['/ar/' + from] = encodeURI('/ar' + to);
  });

  const notFound = (ar) => `<!DOCTYPE html><html lang="${ar ? 'ar' : 'en'}"${ar ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${ar ? 'الصفحة غير موجودة' : 'Page not found'}</title></head><body style="font-family:sans-serif;text-align:center;padding:60px 20px"><h1>${ar ? 'الصفحة غير موجودة' : 'Page not found'}</h1><p><a href="${ar ? '/ar' : '/'}">Aqar Factory</a></p></body></html>`;
  write('404.html', notFound(false));
  fs.writeFileSync(path.join(ROOT, 'cf', 'generated.json'), JSON.stringify({ supabase: { url: SUPA, key: KEY }, redirects, permanent, filters, notFound: { en: notFound(false), ar: notFound(true) } }));

  write('_routes.json', JSON.stringify({ version: 1, include: ['/*'], exclude: ['/admin/*', '/_img/*', '/fonts/*', '/*.css', '/*.js', '/*.png', '/*.jpg', '/*.ico', '/*.svg', '/*.webp', '/*.xml', '/*.txt'] }));
  // (a font file that ever changes needs a new name: browsers keep these for a year)
  write('_headers', ['/*', '  Strict-Transport-Security: max-age=63072000', '', '/admin/*', '  X-Robots-Tag: noindex, nofollow', '', '/_img/*.webp', '  Cache-Control: public, max-age=31536000, immutable', '', '/_img/*.jpg', '  Cache-Control: public, max-age=31536000, immutable', '','/fonts/*.woff2', '  Cache-Control: public, max-age=31536000, immutable', ''].join('\n'));

  const count = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0);
  const total = count(OUT);
  log(`pages written: ${pages}, redirects: ${Object.keys(redirects).length}, files: ${total}, problems: ${failures.length}`);
  failures.slice(0, 20).forEach(f => console.log('  problem:', f));
  if (total > 20000) throw new Error('more than 20,000 files (Cloudflare Pages free limit)');
  // a few broken pages should not block a publish; many mean something is wrong
  if (failures.length > Math.max(10, pages * 0.02)) throw new Error('too many pages failed — build stopped');
})().catch((e) => { console.error('BUILD FAILED:', e.stack || e.message); process.exit(1); });
