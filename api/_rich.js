/* ============================================================
   AQAR FACTORY — the admin's rich content as clean HTML (server side)
   ------------------------------------------------------------
   The content editor saves blocks whose text is HTML, often pasted from
   Word or a chat tool. Visitors see it drawn by blocks-render.js; the
   crawler version is built here. It keeps the structure (headings, lists,
   tables, links, bold) and nothing else: only the tags listed below are
   written, with no styles, scripts or classes, and always properly closed.
   ============================================================ */
const SITE = 'https://www.aqar-factory.com';

// source tag -> written tag (h1 becomes h2: the page already has its one h1)
const TAGS = {
  h1: 'h2', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h4', h6: 'h4', p: 'p', pre: 'p', ul: 'ul', ol: 'ol', li: 'li',
  table: 'table', thead: 'thead', tbody: 'tbody', tfoot: 'tfoot', tr: 'tr', td: 'td', th: 'th', caption: 'caption',
  blockquote: 'blockquote', a: 'a', b: 'strong', strong: 'strong', i: 'em', em: 'em', u: 'u', br: 'br', hr: 'hr', img: 'img'
};
// containers that are not written, but end the current paragraph
const BREAKS = new Set(['div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'figure', 'figcaption', 'fieldset', 'form', 'center', 'address', 'dl', 'dt', 'dd', 'body', 'html']);
// removed together with everything inside them
const DROP = 'script|style|title|head|svg|template|noscript|iframe|object|textarea|select';
const INLINE = new Set(['a', 'strong', 'em', 'u']);
const LEAF = new Set(['p', 'h2', 'h3', 'h4']); // cannot hold other blocks
const TEXT_HOLDERS = new Set(['p', 'h2', 'h3', 'h4', 'li', 'td', 'th', 'blockquote', 'caption']);
const NEEDS_CHILD = new Set(['ul', 'ol', 'table', 'thead', 'tbody', 'tfoot', 'tr']);
const SECTIONS = new Set(['table', 'thead', 'tbody', 'tfoot']);

const escText = (s) => s.replace(/&(?!(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const decode = (s) => String(s).replace(/&quot;/g, '"').replace(/&#39;|&#x27;/gi, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function attr(tag, name) {
  const m = tag.match(new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'>]+))', 'i'));
  return m ? decode(m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]).trim() : '';
}

// web, mail and phone links only; a site path or a relative address becomes a full address
function safeHref(href) {
  const h = String(href || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!h) return '';
  if (/^(https?:\/\/|mailto:|tel:|#)/i.test(h)) return h;
  if (/^\/\//.test(h)) return 'https:' + h;
  if (/^[a-z][a-z0-9+.-]*:/i.test(h)) return '';
  if (/^www\./i.test(h)) return 'https://' + h;
  return SITE + (h.startsWith('/') ? h : '/' + h);
}

function sanitize(html) {
  const source = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(new RegExp('<(' + DROP + ')\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>', 'gi'), ' ')
    .replace(new RegExp('<(?:script|style)\\b[\\s\\S]*$', 'i'), '');
  const tokens = source.match(/<![^>]*>|<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^'"<>])*>|[^<]+|</g) || [];
  const out = [];
  const open = []; // names of the written tags that are not closed yet
  const top = () => open[open.length - 1];
  const pop = () => out.push(`</${open.pop()}>`);
  const push = (name, attrs = '') => { out.push(`<${name}${attrs}>`); open.push(name); };
  const closeText = () => { while (open.length && (INLINE.has(top()) || LEAF.has(top()))) pop(); };
  const popTo = (names) => { while (open.length && !names.has(top())) pop(); };
  const holder = () => { // the nearest element that decides whether text may be written here
    for (let i = open.length - 1; i >= 0; i--) {
      if (TEXT_HOLDERS.has(open[i])) return true;
      if (NEEDS_CHILD.has(open[i])) return false;
    }
    return false;
  };
  const makeHolder = () => {
    if (holder()) return;
    while (open.length && INLINE.has(top())) pop();
    const t = top();
    if (t === 'ul' || t === 'ol') push('li');
    else if (t === 'tr') push('td');
    else if (SECTIONS.has(t)) { push('tr'); push('td'); }
    else push('p');
  };
  const startRow = () => {
    popTo(new Set(['table', 'thead', 'tbody', 'tfoot']));
    if (!open.length) push('table');
    push('tr');
  };
  // a block (heading, list, quote) written inside a list or a table needs its own item / cell
  const makeBlockHome = () => {
    if (top() === 'ul' || top() === 'ol') push('li');
    else if (top() === 'tr') push('td');
    else if (SECTIONS.has(top())) { push('tr'); push('td'); }
  };

  for (const token of tokens) {
    const tag = token.length > 1 && token[0] === '<' ? token.match(/^<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)/) : null;
    if (!tag) {
      if (token.startsWith('<!')) continue;
      if (!token.replace(/&nbsp;/gi, ' ').trim()) { if (holder()) out.push(' '); continue; }
      makeHolder();
      out.push(escText(token));
      continue;
    }
    const closing = tag[1] === '/';
    const source_ = tag[2].toLowerCase();
    if (BREAKS.has(source_)) { closeText(); continue; }
    const name = TAGS[source_];
    if (!name) continue; // span, font and the like: their text stays

    if (closing) {
      if (name === 'br' || name === 'hr' || name === 'img') continue;
      const at = open.lastIndexOf(name);
      if (at === -1) continue;
      // a stray </li> or </p> inside a nested list or table must not close the outer one
      if (!INLINE.has(name) && open.slice(at + 1).some((n) => n === 'table' || ((name === 'li') && (n === 'ul' || n === 'ol') && open.lastIndexOf('li') === at))) continue;
      while (open.length > at) pop();
      continue;
    }

    if (name === 'br') { if (holder()) out.push('<br>'); continue; }
    if (name === 'hr') { closeText(); if (!NEEDS_CHILD.has(top())) out.push('<hr>'); continue; }
    if (name === 'img') {
      const src = safeHref(attr(token, 'src'));
      if (!/^https?:/i.test(src)) continue;
      makeHolder();
      // data-dim: the site build writes the photo's width and height in its place
      out.push(`<img data-dim="content" src="${escAttr(src)}" alt="${escAttr(attr(token, 'alt'))}">`);
      continue;
    }
    if (name === 'a') {
      const at = open.lastIndexOf('a');
      if (at !== -1) while (open.length > at) pop();
      const href = safeHref(attr(token, 'href'));
      if (!href) continue;
      makeHolder();
      push('a', ` href="${escAttr(href)}"`);
      continue;
    }
    if (INLINE.has(name)) { makeHolder(); push(name); continue; }
    if (LEAF.has(name) || name === 'ul' || name === 'ol' || name === 'blockquote') {
      closeText();
      makeBlockHome();
      push(name);
      continue;
    }
    if (name === 'li') {
      closeText();
      // close the previous item of this list (but not an item of an outer list)
      while (open.length && top() !== 'ul' && top() !== 'ol' && open.some((n) => n === 'ul' || n === 'ol')) pop();
      if (top() !== 'ul' && top() !== 'ol') push('ul');
      push('li');
      continue;
    }
    if (name === 'table') {
      closeText();
      if (top() === 'ul' || top() === 'ol') push('li');
      else if (NEEDS_CHILD.has(top())) continue;
      push('table');
      continue;
    }
    if (name === 'thead' || name === 'tbody' || name === 'tfoot' || name === 'caption') {
      popTo(new Set(['table']));
      if (!open.length) push('table');
      push(name);
      continue;
    }
    if (name === 'tr') { startRow(); continue; }
    if (name === 'td' || name === 'th') {
      popTo(new Set(['tr']));
      if (!open.length) startRow();
      let attrs = '';
      for (const key of ['colspan', 'rowspan']) { const v = parseInt(attr(token, key), 10); if (v > 1 && v < 100) attrs += ` ${key}="${v}"`; }
      push(name, attrs);
    }
  }
  while (open.length) pop();

  let result = out.join('');
  // empty leftovers (spacing paragraphs, bold around nothing); table cells stay, they keep the columns
  const empty = /<(p|h2|h3|h4|li|ul|ol|blockquote|strong|em|u|a|caption)(?: [^<>]*)?>(?:\s|&nbsp;|\u00a0|<br>)*<\/\1>/g;
  for (let previous = ''; previous !== result;) { previous = result; result = result.replace(empty, (m, n) => (/^(strong|em|u|a)$/.test(n) && /\s|&nbsp;/.test(m.replace(/<[^>]*>/g, '')) ? ' ' : '')); }
  return result.replace(/<br>(\s*<\/(?:p|li|td|th|h2|h3|h4)>)/g, '$1').trim();
}

// the whole block list of a project, unit or article. "figure" is for the visitor's page: pictures
// are wrapped as blocks-render.js draws them, so nothing moves when the script redraws the text
function blocksToHtml(blocks, { altText = '', word = 'image', imageUrl = (u) => u, figure = false } = {}) {
  let imageNo = 0;
  // a different description per picture (name + running number), not one repeated alt
  const picture = (src, own) => {
    if (!src) return '';
    const img = `<img data-dim="content" src="${escAttr(imageUrl(src))}" alt="${escAttr(`${altText} – ${word} ${++imageNo}`)}"${figure ? ' loading="lazy"' : ''}>`;
    return figure && own ? `<figure class="blog-block-image">${img}</figure>` : img;
  };
  const slot = (s) => (!s ? '' : s.type === 'image' ? picture(s.image) : sanitize(s.text));
  return (Array.isArray(blocks) ? blocks : []).map((b) => {
    if (!b) return '';
    switch (b.type) {
      case 'image': return picture(b.image, true);
      // a heading field sometimes holds whole pasted paragraphs: those come out as paragraphs
      case 'heading': return b.text ? sanitize(`<h2>${b.text}</h2>`) : '';
      case 'quote':
      case 'callout': return b.text ? sanitize(`<blockquote>${b.text}</blockquote>`) : '';
      case 'list': {
        const items = String(b.text || '').split('\n').map((s) => s.trim()).filter(Boolean);
        return items.length ? `<ul>${items.map((i) => `<li>${escText(i)}</li>`).join('')}</ul>` : '';
      }
      case 'table': {
        const rows = Array.isArray(b.cells) ? b.cells : [];
        return rows.length ? sanitize(`<table><tbody>${rows.map((r) => `<tr>${(r || []).map((c) => `<td>${(c && c.text) || ''}</td>`).join('')}</tr>`).join('')}</tbody></table>`) : '';
      }
      case 'columns': return slot(b.left) + slot(b.right);
      case 'icon-row': {
        const items = (Array.isArray(b.items) ? b.items : []).map((i) => i && i.label).filter(Boolean);
        return items.length ? `<ul>${items.map((i) => `<li>${escText(String(i))}</li>`).join('')}</ul>` : '';
      }
      case 'button': {
        const href = b.whatsapp ? '' : safeHref(b.url);
        return href && b.label ? `<p><a href="${escAttr(href)}">${escText(String(b.label))}</a></p>` : '';
      }
      case 'video': {
        const href = safeHref(b.text);
        return href ? `<p><a href="${escAttr(href)}">${word === 'صورة' ? 'فيديو' : 'Video'}</a></p>` : '';
      }
      case 'divider': return '<hr>';
      default: return sanitize(b.text);
    }
  }).filter(Boolean).join('\n');
}

module.exports = { sanitize, blocksToHtml, safeHref };
