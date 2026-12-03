// The Chrome extension (extension/): which channel a Twitch address is, and the chat logs address it opens.
// links.js and background.js are classic scripts, so they run here in a vm (chrome.* stubbed); content.js runs in
// jsdom against a stand-in viewer card. No browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crc32, inflateRawSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const dir = new URL('../extension/', import.meta.url);
const box = { URL, URLSearchParams };
vm.runInNewContext(await readFile(new URL('links.js', dir), 'utf8'), box);
const { channelFromUrl, logsUrl, menuUrl, cleanLogin, statsUrl, statsMenuUrl } = box.chatLogsLinks;

test('channels from twitch.tv addresses', () => {
  assert.equal(channelFromUrl('https://www.twitch.tv/xQc'), 'xqc');
  assert.equal(channelFromUrl('https://twitch.tv/forsen/videos?filter=archives'), 'forsen');
  assert.equal(channelFromUrl('https://m.twitch.tv/forsen'), 'forsen');
  assert.equal(channelFromUrl('https://www.twitch.tv/popout/forsen/chat?popout='), 'forsen');
  assert.equal(channelFromUrl('https://www.twitch.tv/popout/forsen/viewercard/someone'), 'forsen');
  assert.equal(channelFromUrl('https://www.twitch.tv/moderator/Forsen'), 'forsen');
  assert.equal(channelFromUrl('https://www.twitch.tv/embed/forsen/chat?parent=example.com'), 'forsen');
  assert.equal(channelFromUrl('https://www.twitch.tv/some_user_99#chat'), 'some_user_99');
});

test("Twitch's own pages and other sites are no channel", () => {
  for (const url of [
    'https://www.twitch.tv/',
    'https://www.twitch.tv/directory/category/just-chatting',
    'https://www.twitch.tv/settings/profile',
    'https://www.twitch.tv/videos/123456789',
    'https://www.twitch.tv/search?term=x',
    'https://www.twitch.tv/subscriptions',
    'https://www.twitch.tv/drops/inventory',
    'https://www.twitch.tv/popout/',
    'https://www.twitch.tv/moderator',
    'https://www.twitch.tv/p/en/legal/terms-of-service/',
    'https://clips.twitch.tv/SomeClipSlug',
    'https://dashboard.twitch.tv/u/forsen/stream-manager',
    'https://nottwitch.tv/forsen',
    'https://twitch.tv.example.com/forsen',
    'https://example.com/twitch.tv/forsen',
    'chrome://extensions/',
    'not a url',
    '',
    undefined,
  ]) assert.equal(channelFromUrl(url), '', String(url));
});

test('logins from names, @names and links', () => {
  assert.equal(cleanLogin(' @Forsen '), 'forsen');
  assert.equal(cleanLogin('https://www.twitch.tv/xQc/videos'), 'xqc');
  assert.equal(cleanLogin('two words'), '');
  assert.equal(cleanLogin('Ölmann'), ''); // a display name in other letters isn't a login
  assert.equal(cleanLogin(undefined), '');
});

test('the chat logs address', () => {
  assert.equal(logsUrl('Forsen', '@SomeOne'), 'https://savavlad.com/#/chatlogs?channel=forsen&user=someone');
  assert.equal(logsUrl('forsen', ''), 'https://savavlad.com/#/chatlogs?channel=forsen');
  assert.equal(logsUrl('', 'someone'), 'https://savavlad.com/#/chatlogs?user=someone');
  assert.equal(logsUrl('', ''), 'https://savavlad.com/#/chatlogs');
  assert.equal(logsUrl('x&y=1', 'a#b'), 'https://savavlad.com/#/chatlogs'); // nothing odd gets into the address
});

test('the right-click menu: a link to a user, a selected name, or the channel', () => {
  const page = 'https://www.twitch.tv/forsen';
  assert.equal(menuUrl({ pageUrl: page, linkUrl: 'https://www.twitch.tv/someone' }), 'https://savavlad.com/#/chatlogs?channel=forsen&user=someone');
  assert.equal(menuUrl({ pageUrl: page, linkUrl: 'https://www.twitch.tv/directory' }), 'https://savavlad.com/#/chatlogs?channel=forsen');
  assert.equal(menuUrl({ pageUrl: page, linkUrl: 'https://example.com/someone' }), 'https://savavlad.com/#/chatlogs?channel=forsen');
  assert.equal(menuUrl({ pageUrl: page, selectionText: 'SomeOne' }), 'https://savavlad.com/#/chatlogs?channel=forsen&user=someone');
  assert.equal(menuUrl({ pageUrl: page }), 'https://savavlad.com/#/chatlogs?channel=forsen');
  // in an embedded chat the frame's channel counts, not the page around it
  assert.equal(menuUrl({ pageUrl: 'https://example.com/', frameUrl: 'https://www.twitch.tv/embed/forsen/chat', selectionText: 'a_b' }), 'https://savavlad.com/#/chatlogs?channel=forsen&user=a_b');
  assert.equal(menuUrl({ pageUrl: 'https://www.twitch.tv/directory', linkUrl: 'https://www.twitch.tv/someone' }), 'https://savavlad.com/#/chatlogs?user=someone');
  assert.equal(menuUrl(undefined), 'https://savavlad.com/#/chatlogs');
});

test('the Streamer stats address, for the channel a Twitch page is', () => {
  const stats = (url) => statsUrl(channelFromUrl(url));
  assert.equal(stats('https://www.twitch.tv/cakez77'), 'https://savavlad.com/#/streamer?channel=cakez77');
  assert.equal(stats('https://www.twitch.tv/xQc'), 'https://savavlad.com/#/streamer?channel=xqc'); // lowercased
  assert.equal(stats('https://www.twitch.tv/forsen/videos?filter=archives'), 'https://savavlad.com/#/streamer?channel=forsen');
  assert.equal(stats('https://www.twitch.tv/popout/Forsen/chat?popout='), 'https://savavlad.com/#/streamer?channel=forsen');
  assert.equal(stats('https://www.twitch.tv/moderator/forsen'), 'https://savavlad.com/#/streamer?channel=forsen');
  assert.equal(stats('https://www.twitch.tv/embed/forsen/chat?parent=example.com'), 'https://savavlad.com/#/streamer?channel=forsen');
  // Twitch's own pages aren't a channel: the empty page, to type one in
  for (const url of ['https://www.twitch.tv/', 'https://www.twitch.tv/directory/following', 'https://www.twitch.tv/settings/profile',
    'https://www.twitch.tv/videos/123456789', 'https://www.twitch.tv/popout/', 'https://www.twitch.tv/moderator',
    'https://www.twitch.tv/search?term=x', 'https://www.twitch.tv/drops/inventory', 'https://www.twitch.tv/wallet', 'https://example.com/forsen']) {
    assert.equal(stats(url), 'https://savavlad.com/#/streamer', url);
  }
  assert.equal(statsUrl('@SomeOne'), 'https://savavlad.com/#/streamer?channel=someone');
  assert.equal(statsUrl('x&y=1'), 'https://savavlad.com/#/streamer'); // nothing odd gets into the address
  assert.equal(statsUrl(undefined), 'https://savavlad.com/#/streamer');
});

test('the right-click stats item: a link to a channel, a selected name, or this channel', () => {
  const page = 'https://www.twitch.tv/forsen';
  assert.equal(statsMenuUrl({ pageUrl: page }), 'https://savavlad.com/#/streamer?channel=forsen');
  assert.equal(statsMenuUrl({ pageUrl: page, linkUrl: 'https://www.twitch.tv/xQc' }), 'https://savavlad.com/#/streamer?channel=xqc');
  assert.equal(statsMenuUrl({ pageUrl: page, linkUrl: 'https://www.twitch.tv/directory' }), 'https://savavlad.com/#/streamer?channel=forsen');
  assert.equal(statsMenuUrl({ pageUrl: page, selectionText: ' Some_One ' }), 'https://savavlad.com/#/streamer?channel=some_one');
  assert.equal(statsMenuUrl({ pageUrl: page, selectionText: 'two words' }), 'https://savavlad.com/#/streamer?channel=forsen');
  assert.equal(statsMenuUrl({ pageUrl: 'https://example.com/', frameUrl: 'https://www.twitch.tv/embed/forsen/chat' }), 'https://savavlad.com/#/streamer?channel=forsen');
  assert.equal(statsMenuUrl({ pageUrl: 'https://www.twitch.tv/directory' }), 'https://savavlad.com/#/streamer');
  assert.equal(statsMenuUrl(undefined), 'https://savavlad.com/#/streamer');
});

test('the manifest asks for little and points at files that exist', async () => {
  const m = JSON.parse(await readFile(new URL('manifest.json', dir), 'utf8'));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.permissions, ['contextMenus']);
  assert.deepEqual(m.host_permissions, ['*://*.twitch.tv/*']);
  assert.match(m.version, /^\d+\.\d+\.\d+$/);
  assert.ok(m.description.length <= 132, 'Chrome takes 132 characters of description');
  const files = [
    m.background.service_worker,
    ...m.content_scripts.flatMap((c) => [...(c.js ?? []), ...(c.css ?? [])]),
    ...Object.values(m.icons),
    ...Object.values(m.action.default_icon),
  ];
  for (const f of files) await readFile(new URL(f, dir)); // throws when one is missing
  // no code from elsewhere: every script is a file in the folder, none loads a URL
  for (const f of files.filter((f) => f.endsWith('.js'))) {
    const src = await readFile(new URL(f, dir), 'utf8');
    assert.doesNotMatch(src, /\beval\(|new Function|import\(|<script|createElement\(['"]script/, f);
  }
});

// the content script against a stand-in viewer card in jsdom: the card's markup is a guess at Twitch's, kept small
async function twitchPage(url) {
  const { JSDOM } = await import('jsdom');
  const dom = new JSDOM('<!doctype html><body><div id="root"></div></body>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.eval(await readFile(new URL('links.js', dir), 'utf8'));
  dom.window.eval(await readFile(new URL('content.js', dir), 'utf8'));
  const settle = () => new Promise((r) => setTimeout(r, 60)); // the observer, then a frame
  // closing the window changes the page too: no frame may run after it
  const close = () => { dom.window.requestAnimationFrame = () => 0; dom.window.close(); };
  const go = (to) => dom.reconfigure({ url: to }); // what history.pushState does to the address
  return { close, go, doc: dom.window.document, root: dom.window.document.getElementById('root'), settle };
}

test('the viewer card gets a Logs button for its user in this channel', async () => {
  const { close, doc, root, settle } = await twitchPage('https://www.twitch.tv/forsen');
  try {
    root.innerHTML = '<div class="viewer-card-layer"><div id="VIEWER_CARD_ID" class="viewer-card"><div class="viewer-card-header__display-name"><a href="/someone"><h4>SomeOne</h4></a></div></div></div>';
    await settle();
    const btns = doc.querySelectorAll('a.savavlad-logs');
    assert.equal(btns.length, 1, 'one button for a card inside a card');
    assert.equal(btns[0].href, 'https://savavlad.com/#/chatlogs?channel=forsen&user=someone');
    assert.equal(btns[0].target, '_blank');
    assert.equal(btns[0].previousElementSibling.tagName, 'A', 'beside the name link, not inside it');

    // another name clicked in chat, shown in other letters and without a link: the clicked login is used
    root.insertAdjacentHTML('beforeend', '<span data-a-user="other_one" id="name">名前</span>');
    doc.getElementById('name').click();
    doc.querySelector('.viewer-card-header__display-name').innerHTML = '<h4>名前</h4>';
    await settle();
    assert.equal(doc.querySelectorAll('a.savavlad-logs').length, 1);
    assert.equal(doc.querySelector('a.savavlad-logs').href, 'https://savavlad.com/#/chatlogs?channel=forsen&user=other_one');
  } finally { close(); }
});

test("7TV's user card gets the button too, and it follows the card's user and the channel", async () => {
  const { close, doc, root, settle, go } = await twitchPage('https://www.twitch.tv/forsen');
  try {
    // the shape of 7TV's card (SevenTV/Extension src/app/chat/UserCard.vue): the name links to twitch.tv/<login>
    root.innerHTML = `<main class="seventv-user-card-container"><div class="seventv-user-card">
      <div class="seventv-user-card-header">
        <div class="seventv-user-card-identity"><div class="seventv-user-card-usertag-container">
          <a href="https://twitch.tv/flawedtrumpet" target="_blank" class="seventv-user-card-usertag"><span>FlawedTrumpet</span></a>
        </div></div>
        <div class="seventv-user-card-interactive">
          <div class="seventv-user-card-metrics"><p>Account created on April 26th, 2024</p></div>
          <div class="seventv-user-card-actions"></div>
        </div>
      </div></div></main>`;
    await settle();
    const btns = doc.querySelectorAll('a.savavlad-logs');
    assert.equal(btns.length, 1);
    assert.equal(btns[0].parentElement.className, 'seventv-user-card-actions');
    assert.equal(btns[0].href, 'https://savavlad.com/#/chatlogs?channel=forsen&user=flawedtrumpet');

    // the card shows someone else
    doc.querySelector('.seventv-user-card-usertag').href = 'https://twitch.tv/someone_else';
    doc.querySelector('.seventv-user-card-metrics').append(doc.createElement('p'));
    await settle();
    assert.equal(doc.querySelector('a.savavlad-logs').href, 'https://savavlad.com/#/chatlogs?channel=forsen&user=someone_else');

    // Twitch moves to another channel without loading a page
    go('https://www.twitch.tv/xqc');
    doc.querySelector('.seventv-user-card-metrics').append(doc.createElement('p'));
    await settle();
    assert.equal(doc.querySelectorAll('a.savavlad-logs').length, 1);
    assert.equal(doc.querySelector('a.savavlad-logs').href, 'https://savavlad.com/#/chatlogs?channel=xqc&user=someone_else');
  } finally { close(); }
});

test('no card, or a card with nobody in it: no button and no error', async () => {
  const { close, doc, root, settle } = await twitchPage('https://www.twitch.tv/popout/forsen/chat');
  try {
    root.innerHTML = '<div class="chat-line__message">hello</div>';
    await settle();
    assert.equal(doc.querySelector('a.savavlad-logs'), null);
    root.innerHTML = '<div id="VIEWER_CARD_ID"><p>loading</p></div>';
    await settle();
    assert.equal(doc.querySelector('a.savavlad-logs'), null);
  } finally { close(); }
});

// a stand-in for the action bar under the player: Twitch's layout classes are hashed, so the stand-in has none
const ACTION_BAR = (follow = 'unfollow-button') => `<div class="info"><a href="/forsen"><h1>forsen</h1></a>
  <div data-target="channel-header-right"><div class="row">
    <div class="follow"><div><div class="anim"><button data-a-target="${follow}" aria-label="Follow"></button></div></div></div>
    <div class="bell"><button data-a-target="notifications-toggle"></button><button aria-label="More"></button></div>
    <div><button>Bits</button></div><div><button>Gift a Sub</button></div>
    <div><button data-a-target="subscribe-button">Subscribe</button></div>
  </div></div></div>`;

test('the action bar gets one Stats button, left of the heart, for this channel', async () => {
  const { close, doc, root, settle, go } = await twitchPage('https://www.twitch.tv/forsen');
  try {
    root.innerHTML = ACTION_BAR();
    await settle();
    const btns = doc.querySelectorAll('a.savavlad-stats');
    assert.equal(btns.length, 1);
    assert.equal(btns[0].parentElement.className, 'row', 'in the row with the other buttons');
    assert.equal(btns[0].nextElementSibling.className, 'follow', 'just left of the heart');
    assert.equal(btns[0].href, 'https://savavlad.com/#/streamer?channel=forsen');
    assert.equal(btns[0].target, '_blank');
    assert.equal(btns[0].textContent, 'Stats');

    // chat and its changes don't add another, nor does following (Follow turns into the heart)
    root.insertAdjacentHTML('beforeend', '<div class="chat-line__message">hi</div>');
    doc.querySelector('[data-a-target="unfollow-button"]').setAttribute('data-a-target', 'follow-button');
    await settle();
    assert.equal(doc.querySelectorAll('a.savavlad-stats').length, 1);

    // Twitch moves to another channel without loading a page, keeping the bar
    go('https://www.twitch.tv/xqc');
    doc.querySelector('h1').textContent = 'xQc';
    await settle();
    assert.equal(doc.querySelectorAll('a.savavlad-stats').length, 1);
    assert.equal(doc.querySelector('a.savavlad-stats').href, 'https://savavlad.com/#/streamer?channel=xqc');

    // React draws the bar again: still one, back in its place
    root.innerHTML = ACTION_BAR('follow-button');
    await settle();
    assert.equal(doc.querySelectorAll('a.savavlad-stats').length, 1);
    assert.equal(doc.querySelector('a.savavlad-stats').nextElementSibling.className, 'follow');

    // off to a page of Twitch's own: the button goes with the channel
    go('https://www.twitch.tv/directory/following');
    root.insertAdjacentHTML('beforeend', '<p>following</p>');
    await settle();
    assert.equal(doc.querySelector('a.savavlad-stats'), null);
  } finally { close(); }
});

test('the Stats button: your own channel (no Follow), and Follow buttons in chat cards', async () => {
  const { close, doc, root, settle } = await twitchPage('https://www.twitch.tv/forsen');
  try {
    // no Follow on your own channel: the bar's first button stands in
    root.innerHTML = '<div data-target="channel-header-right"><div class="row"><div class="edit"><button>Edit</button></div><div><button>Share</button></div></div></div>';
    await settle();
    assert.equal(doc.querySelectorAll('a.savavlad-stats').length, 1);
    assert.equal(doc.querySelector('a.savavlad-stats').nextElementSibling.className, 'edit');

    // a viewer card's Follow button isn't the channel's bar
    root.innerHTML = `<div class="stream-chat"><div id="VIEWER_CARD_ID"><div class="viewer-card-header__display-name"><a href="/someone"><h4>SomeOne</h4></a></div>
      <div><div><button data-a-target="follow-button"></button></div><div><button>Whisper</button></div></div></div></div>`;
    await settle();
    assert.equal(doc.querySelector('a.savavlad-stats'), null);
    assert.equal(doc.querySelectorAll('a.savavlad-logs').length, 1, 'the card still gets its Logs button');

    // markup it doesn't know: nothing, and no error
    root.innerHTML = '<button data-a-target="follow-button"></button>';
    await settle();
    assert.equal(doc.querySelector('a.savavlad-stats'), null);
  } finally { close(); }
});

test('the service worker: menu items for logs and stats, and menu or toolbar clicks open a tab beside', async () => {
  const on = {};
  const made = [];
  const opened = [];
  const event = (name) => ({ addListener: (f) => { on[name] = f; } });
  const chrome = {
    runtime: { onInstalled: event('installed') },
    contextMenus: { removeAll: (cb) => cb(), create: (m) => made.push(m), onClicked: event('menu') },
    action: { onClicked: event('action') },
    tabs: { create: async (t) => { opened.push(t); } },
  };
  const sw = { URL, URLSearchParams, chrome };
  sw.self = sw;
  sw.importScripts = (f) => vm.runInContext(readFileSync(new URL(f, dir), 'utf8'), sw);
  vm.createContext(sw);
  vm.runInContext(await readFile(new URL('background.js', dir), 'utf8'), sw);

  on.installed();
  assert.deepEqual(made.map((m) => m.title), ['Chat logs on savavlad.com', 'Streamer stats on savavlad.com', 'Streamer stats for this channel']);
  assert.deepEqual([...made[0].documentUrlPatterns], ['*://*.twitch.tv/*']);
  assert.deepEqual([...made[1].documentUrlPatterns], ['*://*.twitch.tv/*']);
  assert.deepEqual([...made[2].contexts], ['action'], 'the third is on the toolbar icon');
  assert.equal(new Set(made.map((m) => m.id)).size, 3);

  const tab = { id: 7, index: 2, url: 'https://www.twitch.tv/forsen' };
  on.menu({ menuItemId: 'chatlogs', pageUrl: tab.url, linkUrl: 'https://www.twitch.tv/someone' }, tab);
  on.action(tab);
  on.action({ id: 8, index: 0 }); // not a Twitch tab: no url to read
  on.menu({ menuItemId: made[1].id, pageUrl: tab.url }, tab);
  on.menu({ menuItemId: made[1].id, pageUrl: tab.url, linkUrl: 'https://www.twitch.tv/xQc' }, tab);
  on.menu({ menuItemId: made[2].id }, tab); // right-click on the toolbar icon
  on.menu({ menuItemId: made[2].id }, { id: 8, index: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(opened)), [
    { url: 'https://savavlad.com/#/chatlogs?channel=forsen&user=someone', index: 3, openerTabId: 7 },
    { url: 'https://savavlad.com/#/chatlogs?channel=forsen', index: 3, openerTabId: 7 },
    { url: 'https://savavlad.com/#/chatlogs', index: 1, openerTabId: 8 },
    { url: 'https://savavlad.com/#/streamer?channel=forsen', index: 3, openerTabId: 7 },
    { url: 'https://savavlad.com/#/streamer?channel=xqc', index: 3, openerTabId: 7 },
    { url: 'https://savavlad.com/#/streamer?channel=forsen', index: 3, openerTabId: 7 },
    { url: 'https://savavlad.com/#/streamer', index: 1, openerTabId: 8 },
  ]);
});

test('the download: the build zips the folder, and the Chat logs page links to it', async () => {
  const { ZIP_NAME, extensionFiles, zip } = await import('./zip-extension.mjs');
  const files = extensionFiles();
  const names = files.map(([n]) => n);
  assert.ok(names.includes('chatlogs-extension/manifest.json'));
  assert.ok(names.includes('chatlogs-extension/icons/icon-16.png'));
  assert.ok(!names.some((n) => n.endsWith('.sh')));
  // read it back through its central directory, as an unzip tool does
  const z = zip(files, new Date(2026, 11, 3, 12, 30, 10));
  const end = z.length - 22;
  assert.equal(z.readUInt32LE(end), 0x06054b50);
  assert.equal(z.readUInt16LE(end + 10), files.length);
  let at = z.readUInt32LE(end + 16);
  for (const [name, data] of files) {
    assert.equal(z.readUInt32LE(at), 0x02014b50);
    const size = z.readUInt32LE(at + 20), nameLen = z.readUInt16LE(at + 28), local = z.readUInt32LE(at + 42);
    assert.equal(z.toString('utf8', at + 46, at + 46 + nameLen), name);
    const start = local + 30 + z.readUInt16LE(local + 26) + z.readUInt16LE(local + 28);
    assert.deepEqual(inflateRawSync(z.subarray(start, start + size)), data, name);
    assert.equal(z.readUInt32LE(at + 16), crc32(data));
    at += 46 + nameLen;
  }
  const view = await readFile(new URL('../src/views/ChatLogs.tsx', import.meta.url), 'utf8');
  assert.ok(view.includes(`href="/${ZIP_NAME}"`), 'Chat logs links to the zip');
  assert.match(await readFile(new URL('../package.json', import.meta.url), 'utf8'), /vite build && node scripts\/zip-extension\.mjs/);
});
