/* On twitch.tv: a "Logs" button in the viewer card (the card you get by clicking a name in chat), linking to that
   chatter's logs in this channel on savavlad.com. Twitch is a React app whose class names change, so the card is
   found by its id and data attributes, watched for with a MutationObserver, and when the markup isn't there
   nothing happens. links.js (loaded first, see manifest.json) builds the address. */
(function () {
  'use strict';

  const links = globalThis.chatLogsLinks;
  if (!links) return;

  // the card's id and its header's class are what Twitch uses today (late 2026); the rest are fallbacks
  const CARDS = '#VIEWER_CARD_ID, [data-a-target="viewer-card"], [data-test-selector="viewer-card"], .viewer-card';
  const NAMES = ['.viewer-card-header__display-name h4', '[data-a-target="viewer-card-display-name"]', 'h4']; // in order
  const CLICKED = '[data-a-user], [data-a-target="chat-message-mention"]';
  const KEEP_CLICK = 10000; // ms a clicked name stays the card's best guess

  // the name clicked last: chat names carry the login in data-a-user, even when they show a display name
  let clicked = { login: '', at: 0 };
  document.addEventListener('click', (e) => {
    const el = e.target instanceof Element ? e.target.closest(CLICKED) : null;
    if (!el) return;
    const login = links.cleanLogin(el.getAttribute('data-a-user') || el.textContent);
    if (login) clicked = { login, at: Date.now() };
    soon();
  }, true);

  /** The login a card is about: its name's link to twitch.tv/<login>, else the name just clicked, else its name. */
  function userOf(card, name) {
    const a = name && (name.closest('a[href]') || name.querySelector('a[href]'));
    const fromLink = a && card.contains(a) ? links.channelFromUrl(a.href) : '';
    if (fromLink) return fromLink;
    if (clicked.login && Date.now() - clicked.at < KEEP_CLICK) return clicked.login;
    return name ? links.cleanLogin(name.textContent) : '';
  }

  function button() {
    const a = document.createElement('a');
    a.className = 'savavlad-logs';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = 'Logs';
    // the card can be dragged by its header: a press on the button is only a press on the button
    for (const type of ['pointerdown', 'mousedown']) a.addEventListener(type, (e) => e.stopPropagation());
    return a;
  }

  function place(card) {
    let name = null;
    for (const sel of NAMES) if ((name = card.querySelector(sel))) break;
    // the card is reused when another name is clicked: a new name (or a new click, when there's no name) redoes it
    const key = name ? name.textContent.trim() : `clicked ${clicked.at}`;
    let btn = card.querySelector('a.savavlad-logs');
    if (btn && btn.dataset.key === key) return; // same person as last time
    const user = userOf(card, name);
    if (!user) { if (btn) btn.remove(); return; }
    const channel = links.channelFromUrl(location.href);
    if (!btn) {
      btn = button();
      const around = name && name.closest('a');
      const after = around && card.contains(around) ? around : name; // never an <a> inside an <a>
      if (after) after.insertAdjacentElement('afterend', btn);
      else card.appendChild(btn);
    }
    btn.dataset.key = key;
    btn.href = links.logsUrl(channel, user);
    btn.title = channel ? `Chat logs of ${user} in ${channel} on savavlad.com` : `Chat logs of ${user} on savavlad.com`;
  }

  function run() {
    queued = false;
    const done = [];
    for (const card of document.querySelectorAll(CARDS)) {
      if (done.some((d) => d.contains(card))) continue; // a card inside a card (the layer and the card) gets one
      try { place(card); } catch (e) { /* Twitch changed its markup: no button, no noise */ }
      done.push(card);
    }
  }

  // chat changes the page all the time: look at most once a frame
  let queued = false;
  function soon() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(run);
  }

  new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  soon();
})();
