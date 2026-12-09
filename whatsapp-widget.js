/* ============================================================
   AQAR FACTORY — header contact button
   ------------------------------------------------------------
   Clicking the header contact button opens a small popup with two
   options — WhatsApp and Call — resolved from the company profile's
   "Primary phone" (calls) and "Secondary phone / WhatsApp" (WhatsApp)
   fields. If only one of the two is configured, the button skips the
   popup and acts directly. WhatsApp still goes through the existing
   short lead-capture form before opening a wa.me chat; Call opens a
   tel: link immediately. The header button stays hidden until at
   least one number is resolved.
   ============================================================ */
(function () {
  'use strict';

  const btn = document.getElementById('waHeaderBtn');
  if (!btn) return;

  const t = window.t || ((s) => s);

  const closeSVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  const waIconSVG = `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path fill="currentColor" d="M12.001 2c-5.523 0-10 4.477-10 10 0 1.762.457 3.417 1.257 4.855l-1.32 4.827 4.947-1.297A9.955 9.955 0 0 0 12.001 22c5.523 0 10-4.477 10-10s-4.477-10-10-10zm0 18.166a8.147 8.147 0 0 1-4.15-1.135l-.298-.177-3.05.8.813-2.976-.194-.307a8.147 8.147 0 0 1-1.293-4.371c0-4.517 3.65-8.166 8.166-8.166 4.517 0 8.166 3.65 8.166 8.166 0 4.517-3.65 8.166-8.166 8.166z"/></svg>`;
  const phoneIconSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;

  let waNumber = '';
  let callNumber = '';

  // ---------- WhatsApp lead-capture modal (unchanged) ----------
  const modal = document.createElement('div');
  modal.className = 'wa-modal';
  modal.id = 'waModal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', t('Chat with us on WhatsApp'));
  modal.innerHTML = `
    <div class="wa-modal-backdrop" id="waModalBackdrop"></div>
    <div class="wa-modal-card">
      <button type="button" class="wa-modal-close" id="waModalClose" aria-label="${t('Close')}">${closeSVG}</button>
      <div class="wa-modal-head">
        <span class="wa-modal-icon" aria-hidden="true">${waIconSVG}</span>
        <div><b>${t('Chat with us on WhatsApp')}</b><small>${t('Usually replies in minutes')}</small></div>
      </div>
      <form id="waForm">
        <label class="wa-field">
          <span>${t('Your name')}</span>
          <input type="text" id="waName" required autocomplete="name">
        </label>
        <label class="wa-field">
          <span>${t("I'm interested in")}</span>
          <select id="waInterest">
            <option>${t('Buying a property')}</option>
            <option>${t('Investment advice')}</option>
            <option>${t('Something else')}</option>
          </select>
        </label>
        <label class="wa-field">
          <span>${t('Your message (optional)')}</span>
          <textarea id="waMessage" placeholder="${t('Tell us about the home, office or space you have in mind…')}"></textarea>
        </label>
        <button type="submit" class="wa-submit">${waIconSVG}<span>${t('Continue on WhatsApp')}</span></button>
      </form>
    </div>`;
  document.body.appendChild(modal);

  const backdrop = modal.querySelector('#waModalBackdrop');
  const modalCloseBtn = modal.querySelector('#waModalClose');
  const form = modal.querySelector('#waForm');

  function openWaModal() {
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    setTimeout(() => { const n = modal.querySelector('#waName'); if (n) n.focus(); }, 250);
  }
  function closeWaModal() {
    modal.classList.remove('open');
    document.body.style.overflow = '';
  }

  backdrop.addEventListener('click', closeWaModal);
  modalCloseBtn.addEventListener('click', closeWaModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('open')) closeWaModal();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!waNumber) return;
    const name = modal.querySelector('#waName').value.trim();
    const interest = modal.querySelector('#waInterest').value;
    const message = modal.querySelector('#waMessage').value.trim();
    const lines = [
      `${t("Hi! I'm")} ${name}.`,
      `${t("I'm interested in")}: ${interest}`
    ];
    if (message) lines.push(`${t('Message')}: ${message}`);
    const url = `https://wa.me/${waNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(url, '_blank', 'noopener');
    closeWaModal();
    form.reset();
  });

  // ---------- large centered contact modal (WhatsApp / Call) ----------
  const arrowSVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M7 17 17 7M9 7h8v8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const cmodal = document.createElement('div');
  cmodal.className = 'contact-modal';
  cmodal.id = 'contactModal';
  cmodal.setAttribute('role', 'dialog');
  cmodal.setAttribute('aria-modal', 'true');
  cmodal.innerHTML = `
    <div class="contact-modal-backdrop" id="contactModalBackdrop"></div>
    <div class="contact-modal-card">
      <button type="button" class="contact-modal-close" id="contactModalClose" aria-label="${t('Close')}">${closeSVG}</button>
      <div class="contact-modal-head">
        <b>${t('Get a Price Quote')}</b>
        <small>${t('Choose how you\'d like to reach us')}</small>
      </div>
      <div class="contact-modal-opts" id="contactModalOpts"></div>
    </div>`;
  document.body.appendChild(cmodal);

  const cBackdrop = cmodal.querySelector('#contactModalBackdrop');
  const cCloseBtn = cmodal.querySelector('#contactModalClose');
  const cOpts = cmodal.querySelector('#contactModalOpts');

  function paintModal() {
    let html = '';
    if (waNumber) {
      html += `<button type="button" class="contact-modal-opt" id="contactWaOpt">
        <span class="contact-modal-ic wa" aria-hidden="true">${waIconSVG}</span>
        <span><b>${t('WhatsApp')}</b><small>${t('Chat with us')}</small></span>
        <span class="arrow" aria-hidden="true">${arrowSVG}</span>
      </button>`;
    }
    if (callNumber) {
      html += `<button type="button" class="contact-modal-opt" id="contactCallOpt">
        <span class="contact-modal-ic call" aria-hidden="true">${phoneIconSVG}</span>
        <span><b>${t('Call us')}</b><small>${t('Speak to our team')}</small></span>
        <span class="arrow" aria-hidden="true">${arrowSVG}</span>
      </button>`;
    }
    cOpts.innerHTML = html;
    const waOpt = cOpts.querySelector('#contactWaOpt');
    if (waOpt) waOpt.addEventListener('click', () => { closeModal(); openWaModal(); });
    const callOpt = cOpts.querySelector('#contactCallOpt');
    if (callOpt) callOpt.addEventListener('click', () => { closeModal(); window.location.href = 'tel:' + callNumber; });
  }

  function openModal() {
    cmodal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    cmodal.classList.remove('open');
    document.body.style.overflow = '';
  }

  cBackdrop.addEventListener('click', closeModal);
  cCloseBtn.addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cmodal.classList.contains('open')) closeModal(); });

  btn.addEventListener('click', () => {
    // only one contact method configured — skip the modal, act directly
    if (waNumber && !callNumber) { openWaModal(); return; }
    if (callNumber && !waNumber) { window.location.href = 'tel:' + callNumber; return; }
    openModal();
  });

  // ---------- floating WhatsApp button — direct chat, no form ----------
  // Always-visible corner button (opposite the AI fab). Unlike the header
  // button above, this skips the lead-capture modal entirely: one click
  // opens wa.me with a message already filled in, ready to send. On a
  // project/unit detail page, project.js/unit.js call window.waFab.setMessage()
  // once the item's name has loaded so the message is contextual; everywhere
  // else it stays on the generic default below.
  let fabMessage = t("Hi! I'm interested in your listings") + ' — ' + t('could you share more details?');
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'wa-fab';
  fab.setAttribute('aria-label', t('Chat with us on WhatsApp'));
  fab.hidden = true;
  fab.innerHTML = waIconSVG;
  document.body.appendChild(fab);
  fab.addEventListener('click', () => {
    if (!waNumber) return;
    window.open(`https://wa.me/${waNumber}?text=${encodeURIComponent(fabMessage)}`, '_blank', 'noopener');
  });
  window.waFab = { setMessage(msg) { if (msg) fabMessage = msg; } };

  // ---------- "ask about a unit or project" — a green header button next to the quote button ----------
  // Opens a small form for the name of the unit or project; sending it opens WhatsApp directly, with
  // one fixed sentence (in the page's language) that carries the typed name. Shown once a WhatsApp
  // number is known.
  const inquiryBtn = document.getElementById('waInquiryBtn');
  if (inquiryBtn) {
    const imodal = document.createElement('div');
    imodal.className = 'wa-modal';
    imodal.id = 'waInquiryModal';
    imodal.setAttribute('role', 'dialog');
    imodal.setAttribute('aria-modal', 'true');
    imodal.setAttribute('aria-label', t('Ask about a unit or project'));
    imodal.innerHTML = `
      <div class="wa-modal-backdrop"></div>
      <div class="wa-modal-card">
        <button type="button" class="wa-modal-close" aria-label="${t('Close')}">${closeSVG}</button>
        <div class="wa-modal-head">
          <span class="wa-modal-icon" aria-hidden="true">${waIconSVG}</span>
          <div><b>${t('Ask about a unit or project')}</b><small>${t('Write its name and we will continue on WhatsApp')}</small></div>
        </div>
        <form id="waInquiryForm">
          <label class="wa-field">
            <span>${t('Name of the unit or project')}</span>
            <input type="text" id="waInquiryName" required maxlength="150" autocomplete="off" placeholder="${t('For example: Waterway North Coast')}">
          </label>
          <button type="submit" class="wa-submit">${waIconSVG}<span>${t('Continue on WhatsApp')}</span></button>
        </form>
      </div>`;
    document.body.appendChild(imodal);
    const iForm = imodal.querySelector('#waInquiryForm');
    const iInput = imodal.querySelector('#waInquiryName');
    const openInquiry = () => {
      imodal.classList.add('open');
      document.body.style.overflow = 'hidden';
      setTimeout(() => iInput.focus(), 250);
    };
    const closeInquiry = () => { imodal.classList.remove('open'); document.body.style.overflow = ''; };
    inquiryBtn.addEventListener('click', openInquiry);
    imodal.querySelector('.wa-modal-backdrop').addEventListener('click', closeInquiry);
    imodal.querySelector('.wa-modal-close').addEventListener('click', closeInquiry);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && imodal.classList.contains('open')) closeInquiry(); });
    iForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = iInput.value.replace(/\s+/g, ' ').trim();
      if (!waNumber || !name) return;
      const text = t('Hello, I would like to ask about "{name}" listed on the Aqar Factory website.').replace('{name}', name);
      window.open(`https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
      closeInquiry();
      iForm.reset();
    });
    window.waInquiryShow = () => { if (waNumber) inquiryBtn.style.display = ''; };
  }

  // resolve WhatsApp + call numbers from the editable company profile; the
  // header button and floating button stay hidden if no WhatsApp number is
  // configured (the header button also needs at least a call number)
  (async function resolveNumbers() {
    try {
      const c = window.store && window.store.getCompany ? await window.store.getCompany() : null;
      if (!c) return;
      waNumber = String(c.phoneSecondary || c.phone || '').replace(/\D/g, '');
      callNumber = String(c.phone || c.phoneSecondary || '').replace(/[^\d+]/g, '');
      if (waNumber || callNumber) { btn.style.display = ''; paintModal(); }
      fab.hidden = !waNumber;
      if (window.waInquiryShow) window.waInquiryShow();
    } catch (_) { /* keep hidden on failure */ }
  })();
})();
