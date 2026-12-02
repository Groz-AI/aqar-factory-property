/* ============================================================
   AQAR FACTORY ADMIN — publishing changes to the live site
   ------------------------------------------------------------
   A saved change reaches visitors and Google within about a minute: the
   router asks the database about a page before it sends it, and has the
   render service draw it again when it changed (cf/fresh.mjs, cf/serve.js).
   The full rebuild of the site (lists, home, sitemap) is requested by the
   server by itself once content has changed and editing has paused
   (cf/serve.js), so nothing here counts down after a save any more.
   This only offers "Publish now", for when the full rebuild is wanted
   at once.
   ============================================================ */
(function () {
  'use strict';

  const BUILD_MS = 4 * 60000;   // a build takes about this long
  const KEY = 'aqar_publish';

  // { askedAt, failedAt }: shared by all tabs and kept after the tab is closed
  let memory = {};
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || memory; } catch (_) { return memory; } };
  function write(patch) {
    memory = Object.assign({}, read(), patch);
    try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch (_) { /* private mode: this tab only */ }
    return memory;
  }

  let client = null, say = null, token = '', busy = false;
  const tr = (s) => (window.t ? window.t(s) : s);

  // saves go to the database as they are (admin.js still wraps its client with this)
  const track = (fetchImpl) => fetchImpl;

  async function refreshToken() {
    try {
      const { data } = await client.auth.getSession();
      token = (data && data.session && data.session.access_token) || '';
    } catch (_) { /* keep the last one */ }
  }

  const request = () => fetch('/api/publish', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ callerToken: token })
  });

  async function publish() {
    if (busy) return;
    const now = Date.now(), s = read();
    // a build asked a moment ago: a second one would add nothing
    if (s.askedAt && now - s.askedAt < BUILD_MS) {
      say(tr('Publishing was already requested — please wait a few minutes'));
      return;
    }
    busy = true;
    const previous = s.askedAt || 0;
    write({ askedAt: now }); // claimed first, so a second tab does not ask too
    paint();
    let error = '';
    try {
      await refreshToken();
      const r = await request();
      if (!r.ok) error = (await r.json().catch(() => ({}))).error || 'failed';
    } catch (_) { error = 'failed'; }
    if (error) write({ askedAt: previous, failedAt: Date.now() });
    else write({ failedAt: 0 });
    busy = false;
    paint();
    if (!error) say(tr('Publishing started — the site updates in about 5 minutes'));
    else if (error === 'not_configured') say(tr('Publishing is not set up yet'), 'err');
    else if (error === 'unauthorized') say(tr('Please sign in again to publish'), 'err');
    else say(tr('Could not start publishing — please try again'), 'err');
  }

  function paint() {
    const button = document.getElementById('publishBtn'), note = document.getElementById('publishNote');
    if (!button || !note) return;
    const s = read();
    button.disabled = busy;
    note.textContent = s.askedAt && Date.now() - s.askedAt < BUILD_MS ? tr('Publishing — the site updates in about 5 minutes') : '';
  }

  // (kept so that signing out still calls it: there is nothing waiting any more)
  async function flush() {}

  function start(supabaseClient, notify) {
    client = supabaseClient;
    say = notify;
    const button = document.getElementById('publishBtn');
    if (button) { button.style.display = ''; button.addEventListener('click', () => publish()); }
    window.addEventListener('storage', (e) => { if (e.key === KEY) paint(); });
    paint();
    setInterval(paint, 30000);
  }

  window.AdminPublish = { track, start, flush };
})();
