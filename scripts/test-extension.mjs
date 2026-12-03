// The Chrome extension (extension/): which channel a Twitch address is, and the chat logs address it opens.
// links.js and background.js are classic scripts, so they run here in a vm (chrome.* stubbed); content.js runs in
// jsdom against a stand-in viewer card. No browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const dir = new URL('../extension/', import.meta.url);
const box = { URL, URLSearchParams };
vm.runInNewContext(await readFile(new URL('links.js', dir), 'utf8'), box);
const { channelFromUrl, logsUrl, menuUrl, cleanLogin } = box.chatLogsLinks;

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

test('the manifest asks for little and points at files that exist', async () => {
  const m = JSON.parse(await readFile(new URL('manifest.json', dir), 'utf8'));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.permissions, ['contextMenus']);
  assert.deepEqual(m.host_permissions, ['*://*.twitch.tv/*']);
  assert.match(m.version, /^\d+\.\d+\.\d+$/);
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
  return { close, doc: dom.window.document, root: dom.window.document.getElementById('root'), settle };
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

test('the service worker: one menu item on Twitch pages, and menu or toolbar clicks open a tab beside', async () => {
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
  assert.equal(made.length, 1);
  assert.equal(made[0].title, 'Chat logs on savavlad.com');
  assert.deepEqual([...made[0].documentUrlPatterns], ['*://*.twitch.tv/*']);

  const tab = { id: 7, index: 2, url: 'https://www.twitch.tv/forsen' };
  on.menu({ menuItemId: 'chatlogs', pageUrl: tab.url, linkUrl: 'https://www.twitch.tv/someone' }, tab);
  on.action(tab);
  on.action({ id: 8, index: 0 }); // not a Twitch tab: no url to read
  assert.deepEqual(JSON.parse(JSON.stringify(opened)), [
    { url: 'https://savavlad.com/#/chatlogs?channel=forsen&user=someone', index: 3, openerTabId: 7 },
    { url: 'https://savavlad.com/#/chatlogs?channel=forsen', index: 3, openerTabId: 7 },
    { url: 'https://savavlad.com/#/chatlogs', index: 1, openerTabId: 8 },
  ]);
});
