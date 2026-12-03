/* On twitch.tv: a "Logs" button in the card you get by clicking a name in chat, linking to that chatter's logs in
   this channel on savavlad.com. Twitch's own viewer card gets it beside the name; 7TV's user card (which takes its
   place when 7TV is installed) gets it under the account lines. Twitch is a React app whose class names change, so
   the cards are found by ids, data attributes and 7TV's own class names, watched for with a MutationObserver, and
   when the markup isn't there nothing happens. links.js (loaded first, see manifest.json) builds the address. */
(function () {
  'use strict';

  const links = globalThis.chatLogsLinks;
  if (!links) return;

  // Twitch's card: its id and its header's class are what Twitch uses today (late 2026); the rest are fallbacks
  const TWITCH_CARDS = '#VIEWER_CARD_ID, [data-a-target="viewer-card"], [data-test-selector="viewer-card"], .viewer-card';
  const TWITCH_NAMES = ['.viewer-card-header__display-name h4', '[data-a-target="viewer-card-display-name"]', 'h4']; // in order
  // 7TV's card (github.com/SevenTV/Extension, src/app/chat/UserCard.vue): the name links to twitch.tv/<login>
  const SEVENTV_CARDS = '.seventv-user-card';
  const SEVENTV_NAME = 'a.seventv-user-card-usertag[href]';
  const SEVENTV_SLOTS = ['.seventv-user-card-actions', '.seventv-user-card-metrics']; // in order
  const CLICKED = '[data-a-user], [data-a-target="chat-message-mention"]';
  const KEEP_CLICK = 10000; // ms a clicked name stays the card's best guess

  // the name clicked last: Twitch's chat names carry the login in data-a-user, even when they show a display name
  let clicked = { login: '', at: 0 };
  document.addEventListener('click', (e) => {
    const el = e.target instanceof Element ? e.target.closest(CLICKED) : null;
    if (el) {
      const login = links.cleanLogin(el.getAttribute('data-a-user') || el.textContent);
      if (login) clicked = { login, at: Date.now() };
    }
    soon();
  }, true);

  const first = (root, selectors) => {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) return el;
    }
    return null;
  };

  function button() {
    const a = document.createElement('a');
    a.className = 'savavlad-logs';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = 'Logs';
    // the cards can be dragged by their header: a press on the button is only a press on the button
    for (const type of ['pointerdown', 'mousedown']) a.addEventListener(type, (e) => e.stopPropagation());
    return a;
  }

  /** Puts the button in a card, or brings it up to date. `key` says who the card shows; `userOf` is asked only when it changes. */
  function show(card, key, userOf, insert) {
    const channel = links.channelFromUrl(location.href);
    key += '|' + channel; // Twitch changes channel without loading a page
    let btn = card.querySelector('a.savavlad-logs');
    if (btn && btn.dataset.key === key) return; // same person, same channel
    const user = userOf();
    if (!user) { if (btn) btn.remove(); return; }
    if (!btn) insert((btn = button()));
    btn.dataset.key = key;
    btn.href = links.logsUrl(channel, user);
    btn.title = channel ? `Chat logs of ${user} in ${channel} on savavlad.com` : `Chat logs of ${user} on savavlad.com`;
  }

  /** Twitch's card: its name's link to twitch.tv/<login>, else the name just clicked, else the name itself. */
  function twitchCard(card) {
    const name = first(card, TWITCH_NAMES);
    // the card is reused when another name is clicked: a new name (or a new click, when there's no name) redoes it
    const key = name ? name.textContent.trim() : `clicked ${clicked.at}`;
    show(card, key, () => {
      const a = name && (name.closest('a[href]') || name.querySelector('a[href]'));
      const fromLink = a && card.contains(a) ? links.channelFromUrl(a.href) : '';
      if (fromLink) return fromLink;
      if (clicked.login && Date.now() - clicked.at < KEEP_CLICK) return clicked.login;
      return name ? links.cleanLogin(name.textContent) : '';
    }, (btn) => {
      const around = name && name.closest('a');
      const after = around && card.contains(around) ? around : name; // never an <a> inside an <a>
      if (after) after.insertAdjacentElement('afterend', btn);
      else card.appendChild(btn);
    });
  }

  /** 7TV's card: the login from its name's link; the button goes in its (empty) actions row. */
  function seventvCard(card) {
    const link = card.querySelector(SEVENTV_NAME);
    const href = link ? link.href : '';
    show(card, href, () => links.channelFromUrl(href), (btn) => (first(card, SEVENTV_SLOTS) || card).appendChild(btn));
  }

  function each(selector, fn, skip) {
    const done = [];
    for (const card of document.querySelectorAll(selector)) {
      if (done.some((d) => d.contains(card)) || (skip && skip(card))) continue; // a card inside a card gets one
      try { fn(card); } catch (e) { /* the markup changed: no button, no noise */ }
      done.push(card);
    }
  }

  function run() {
    queued = false;
    each(SEVENTV_CARDS, seventvCard);
    each(TWITCH_CARDS, twitchCard, (card) => card.querySelector(SEVENTV_CARDS) || card.closest(SEVENTV_CARDS));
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
