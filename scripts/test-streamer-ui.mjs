import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import { JSDOM } from 'jsdom';
import { rolldown } from 'rolldown';

// Streamer stats rendered in jsdom (a DOM in Node, no browser): the channel's header with its tabs, and each tab
// (Overview, Streams, Games, Statistics, Clips) at a phone's width and a computer's, live and offline, with a fake
// server answering the report and SullyGnome's history. The sky, PageHead, sync and the box-art colours are stubbed.
// How it looks still wants a look in a real browser.
const root = new URL('..', import.meta.url).pathname;

let code = null;
async function bundle() {
  if (code) return code;
  const b = await rolldown({
    input: 'smoke:entry',
    logLevel: 'silent',
    transform: { jsx: { runtime: 'automatic', importSource: 'preact' } },
    resolve: { alias: { preact: root + 'node_modules/preact' } },
    plugins: [{
      name: 'smoke',
      resolveId(id, importer) {
        if (id === 'smoke:entry') return '\0smoke:entry';
        if (id.endsWith('.css')) return '\0css';
        if (id.includes('?worker')) return '\0worker';
        if (/\/db$/.test(id) && importer?.includes('/src/lib/')) return '\0db';
        if (/(^|\/)sync$/.test(id) && importer?.includes('/src/')) return '\0sync';
        if (/\/PageHead$/.test(id)) return '\0pagehead';
        if (/\/Sky$/.test(id)) return '\0sky';
        if (/\/artColor$/.test(id)) return '\0art';
      },
      load(id) {
        if (id === '\0css' || id === '\0worker') return 'export default {};';
        if (id.endsWith('/src/lib/i18n.ts')) return readFileSync(id, 'utf8').replace("await import('../data/ro')", 'null');
        if (id === '\0db') return `
          const kv = new Map();
          const done = (v) => Promise.resolve(v);
          export const onBlocked = () => {};
          export const db = {
            update: async (key, change) => { const next = change(kv.get(key)); kv.set(key, next); return next; },
            reconcileEntries: async () => {},
            all: () => done([]), put: () => done(), putMany: () => done(), del: () => done(), clear: () => done(),
            get: (key) => done(kv.get(key)), set: (key, v) => (kv.set(key, v), done()),
            photo: () => done(undefined), photos: () => done([]), photoIds: () => done([]), putPhotos: () => done(), delPhotos: () => done(), clearPhotos: () => done(),
          };`;
        if (id === '\0sync') return `
          import { observable } from '${root}src/lib/store.ts';
          const status$ = observable({ on: false, state: 'idle' });
          export const useSync = status$.use;
          export const syncNow = () => Promise.resolve();
          export const formatCode = (c) => c; export const parseCode = (c) => c; export const docJSON = () => ({});
          export const startSync = () => {}; export const stopSync = () => {}; export const initSync = () => {};
          export const joinSync = async () => {}; export const removeServerCopy = async () => {};`;
        if (id === '\0pagehead') return `
          import { h } from 'preact';
          export function PageHead({ title, subtitle }) { return h('header', { class: 'page-head' }, h('h1', null, title), subtitle && h('p', { class: 'subtitle' }, subtitle)); }`;
        if (id === '\0sky') return 'export function Sky() { return null; }';
        if (id === '\0art') return 'export const useArtColors = () => new Map(); export const colorOfPixels = () => null;';
        if (id === '\0smoke:entry') return `
          export { Streamer } from '${root}src/views/Streamer.tsx';
          export { h, render } from 'preact';
          export { act } from 'preact/test-utils';`;
      },
    }],
  });
  code = (await b.generate({ format: 'iife', name: 'SM', codeSplitting: false })).output[0].code;
  await b.close();
  return code;
}

/* ---------- a channel: a year of Twitch's own streams, and SullyGnome's back to 2023 ---------- */

const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const now = Date.now();
const box = (id) => `https://static-cdn.jtvnw.net/ttv-boxart/${id}-52x72.jpg`;
const games = { 1: ['Just Chatting', box(1)], 2: ['Path of Exile', box(2)], 3: ['World of Warcraft', null] };
/** the start of yesterday's stream, the one with the most recorded */
const yesterday = now - DAY - 8 * HOUR;

function report({ live }) {
  const streams = [];
  // a stream most days of the last 50, chatting then a game; the newest live
  for (let k = 0; k < 50; k++) {
    if (k % 7 === 3) continue;
    const start = now - k * DAY - (live && k === 0 ? 2 * HOUR : 8 * HOUR);
    const len = live && k === 0 ? 2 * HOUR : (4 + (k % 4)) * HOUR;
    const recorded = k < 20;
    streams.push({
      start, end: start + len, title: `Stream ${k}`, vod: `v${k}`, ...(live && k === 0 ? { live: true } : {}),
      segs: [['1', 0, HOUR], [k % 2 ? '2' : '3', HOUR, len - HOUR]],
      ...(recorded ? { avg: 5000 + k * 37, peak: 7000 + k * 51, curve: [[0, 4000], [60, 6000], [120, 5500]] } : {}),
      ...(k < 40 ? { views: 1000 + k } : {}),
    });
    // yesterday's was recorded with its followers along it and a title change
    if (k === 1) Object.assign(streams.at(-1), {
      curve: [[0, 4000, 900000], [60, 6000, 900020], [120, 5500, 900015], [180, 5800, 900040]],
      titles: [[start, 'First title'], [start + 90 * MIN, 'Second title']],
    });
  }
  return {
    login: 'alpha', name: 'Alpha', avatar: 'https://example.test/a.png', banner: live ? 'https://example.test/banner.jpg' : null, bio: 'Hello there',
    createdAt: Date.UTC(2014, 1, 12), followers: 951768, partner: true, affiliate: false, language: 'en',
    live: live ? { title: 'Live now!', game: 'Path of Exile', box: box(2), viewers: 6100, since: streams[0].start } : null,
    mining: false, now, recordingSince: now - 20 * DAY, vodsMissing: false, streams, games,
    followerDays: Array.from({ length: 20 }, (_, i) => [Math.floor((now - (19 - i) * DAY) / DAY) * DAY, 950000 + i * 90]),
    trackerDays: [[Math.floor(now / DAY) * DAY, 114, 5663, 7888, 951768, 221331, 2346]],
    recentClips: [{ slug: 'r1', title: 'Big moment', views: 1200, at: yesterday + 2 * HOUR, game: '2', secs: 25, thumb: 'https://example.test/r.jpg' }],
    clips: Array.from({ length: 12 }, (_, i) => ({ slug: `c${i}`, title: i === 3 ? '' : `Clip ${i}`, views: 90000 - i * 7000, at: Date.UTC(2017 + (i % 9), i % 12, 3), game: i % 3 ? '2' : '1', secs: 30, thumb: i % 4 ? 'https://example.test/t.jpg' : null })),
    summary: { avg: 5663, peak: 7888, hoursWatched: 221331, minutes: 2346, followers: -371, followersTotal: 951768, rank: 114 },
    history: true,
  };
}

function history() {
  const streams = [];
  // every other day from January 2023 until 60 days ago
  for (let at = Date.UTC(2023, 0, 2, 18); at < now - 60 * DAY; at += 2 * DAY) {
    const k = streams.length;
    streams.push([at, 300 + (k % 5) * 30, 4000 + (k % 50) * 40, 6000 + (k % 50) * 60, (k % 9) - 2, 0, k % 3 ? ['2', 'name:Old Game'] : ['3']]);
  }
  return { known: true, syncing: false, streams, games: { ...games, 'name:Old Game': ['Old Game', null] }, mins: { 2023: { 2: 600, 'name:Old Game': 200, 3: 900 } } };
}

/* ---------- the page ---------- */

const windows = [];
after(() => windows.forEach((w) => w.close()));
const WIDTH = /\((min|max)-width:\s*([\d.]+)px\)/g;

async function open(query, { width = 375, live = false, noHistory = false, summary = true } = {}) {
  const src = await bundle();
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'https://savavlad.com/#/streamer', pretendToBeVisual: true, runScripts: 'outside-only' });
  const { window } = dom;
  windows.push(window);
  const errors = [];
  window.addEventListener('error', (e) => errors.push(String(e.error?.stack ?? e.message)));
  window.console.error = (...a) => errors.push(a.map(String).join(' '));
  window.innerWidth = width;
  window.matchMedia = (q) => {
    let matches = true;
    for (const [, kind, px] of q.matchAll(WIDTH)) matches &&= kind === 'min' ? width >= +px : width <= +px;
    if (/prefers-reduced-motion:\s*reduce/.test(q)) matches = true;
    else if (/hover:\s*hover/.test(q)) matches = width >= 1024;
    else if (/prefers-color-scheme/.test(q)) matches = false;
    return { matches, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} };
  };
  window.CSS ??= { supports: () => false, escape: (s) => s };
  window.IntersectionObserver = class { constructor(f) { this.f = f; } observe(el) { this.f([{ target: el, isIntersecting: true }], this); } unobserve() {} disconnect() {} takeRecords() { return []; } };
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.requestIdleCallback = (f) => setTimeout(() => f({ timeRemaining: () => 10, didTimeout: false }), 1);
  window.scrollTo = () => {};
  window.Element.prototype.scrollIntoView = function () {};
  window.Element.prototype.setPointerCapture = function () {};
  window.Element.prototype.getBoundingClientRect = function () { return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: 40, width, height: 40, toJSON() {} }; };
  // charts measure their box: give every element the page's width, less a little
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { get: () => Math.min(width, 1300) - 40, configurable: true });
  const asked = [];
  window.fetch = async (url) => {
    asked.push(String(url));
    const ok = (body) => ({ ok: true, status: 200, json: async () => body });
    if (String(url).startsWith('/api/streamers?') || url === '/api/streamers') return ok({ channels: [{ login: 'alpha', name: 'Alpha', live: null, mining: false }] });
    if (String(url).endsWith('/history')) return noHistory ? ok({ known: false, syncing: false, streams: [], games: {}, mins: {} }) : ok(history());
    if (String(url).startsWith('/api/streamers/alpha')) return ok({ ...report({ live }), ...(summary ? {} : { summary: null }) });
    return { ok: false, status: 404, json: async () => ({ error: 'nope' }) };
  };
  window.eval(src);
  const { Streamer, h, render, act } = window.SM;
  const host = window.document.getElementById('app');
  const wait = (ms = 40) => new Promise((r) => setTimeout(r, ms));
  await act(() => render(h(Streamer, { query: new URLSearchParams(query) }), host));
  for (let i = 0; i < 40; i++) { await wait(); if (window.document.querySelector('.sr-hero') && (noHistory || asked.some((u) => u.endsWith('/history')))) break; }
  await act(() => wait(80));
  const $ = (s) => window.document.querySelector(s), $$ = (s) => [...window.document.querySelectorAll(s)];
  const click = async (el) => { if (typeof el === 'string') el = $(el); if (!el) throw new Error('nothing to click'); await act(() => el.click()); await wait(); };
  return { window, document: window.document, $, $$, click, errors, asked };
}

function badText(document) {
  const text = document.body.textContent ?? '';
  return ['NaN', 'undefined', '[object', 'Infinity', 'null'].filter((w) => new RegExp(`\\b${w.replace('[', '\\[')}`).test(text));
}

const TABS = ['', 'tab=streams', 'tab=games', 'tab=stats', 'tab=clips'];

test('every tab draws at a phone’s width and a computer’s, live and offline, with nothing broken in its text', async () => {
  for (const tab of TABS) for (const width of [375, 1300]) for (const live of [false, true]) {
    const p = await open(`channel=alpha${tab ? '&' + tab : ''}`, { width, live });
    const at = `${tab || 'overview'} at ${width}${live ? ', live' : ''}`;
    assert.deepEqual(p.errors, [], at);
    assert.deepEqual(badText(p.document), [], at);
    assert.ok(p.$('.sr-hero'), `the header, ${at}`);
    assert.equal(p.$$('.sr-tabs [role="tab"]').length, 5, `five tabs, ${at}`);
    assert.equal(p.$('.sr-tabs [aria-selected="true"]').textContent, ['Overview', 'Streams', 'Games', 'Statistics', 'Clips'][TABS.indexOf(tab)], at);
  }
});

test('the overview: the header, eight figures, the career, the latest streams, the profile, the games and the clips', async () => {
  const p = await open('channel=alpha', { width: 1300, live: true });
  assert.equal(p.$('.sr-hero-name').textContent, 'Alpha');
  assert.match(p.$('.sr-rank').textContent, /114/);
  assert.ok(p.$('.sr-live-pill'), 'marked live');
  assert.match(p.$('.sr-hero-bg').getAttribute('style'), /banner\.jpg/);
  assert.equal(p.$$('.sr-tile').length, 12, 'eight in the summary, four over the lifetime');
  assert.ok(p.$$('.sr-tile b').every((b) => b.textContent.trim()), 'every tile has a figure');
  assert.ok(p.$('.sr-livecard img[src*="previews-ttv/live_user_alpha"]'), 'a still of the stream on now');
  assert.ok(p.$$('.sr-combo .sr-col').length > 10, 'the career a month at a time');
  assert.equal(p.$$('.sr-recent-grid li').length, 15);
  assert.ok(p.$('.sr-rs.live'), 'the stream on now is marked');
  assert.match(p.$('.sr-profile').textContent, /Ranked #114/);
  assert.match(p.$('.sr-profile').textContent, /951,768/);
  assert.ok(p.$$('.sr-gcard').length >= 2);
  assert.ok(p.$('.sr-gcard img[src*="-144x192.jpg"]'), 'covers asked for at a bigger size');
  assert.equal(p.$$('.sr-popclips li').length, 4);
  assert.ok(p.$$('.sr-kv dl > div').length >= 10);
  // the lifetime reaches back to 2023 through the history
  const first = p.$$('.sr-block .chart-sub').map((x) => x.textContent).find((x) => /since/.test(x));
  assert.match(first, /2023/);

  // a stream opens on its own page, in the address so the back button closes it
  await p.click(p.$$('.sr-rs')[1]);
  assert.match(p.window.location.hash, new RegExp(`stream=${yesterday}`));

  // the chevron goes to the tab with more of it
  let to = null;
  p.window.history.replaceState = (_s, _t, url) => (to = String(url));
  p.window.history.pushState = (_s, _t, url) => (to = String(url));
  await p.click(p.$$('.sr-go')[0]);
  assert.match(String(to ?? p.window.location.hash), /tab=streams/);
});

test('the streams tab: a calendar a year to a row, back to the first stream, a game to pick', async () => {
  const p = await open('channel=alpha&tab=streams', { width: 1300 });
  const years = p.$$('.cal-year svg');
  assert.equal(years.length, new Date().getFullYear() - 2023 + 1, 'every year since 2023');
  const cells = p.$$('.cal-year rect');
  assert.ok(cells.length > 365 * 2, 'a cell a day');
  assert.ok(cells.some((r) => /^l[1-5]$/.test(r.getAttribute('class'))), 'days live shaded');
  assert.ok(cells.some((r) => r.getAttribute('class') === 'l0'), 'days off left plain');
  assert.ok(p.$('.sr-heat'), 'when they’re live');
  assert.ok(p.$$('.sr-streams li').length > 0, 'every stream');
});

test('the games tab: the time as a strip, the games in a table to sort', async () => {
  const p = await open('channel=alpha&tab=games', { width: 1300 });
  const segs = p.$$('.sr-dist-seg');
  assert.ok(segs.length >= 2);
  const shares = segs.map((s) => parseFloat(s.querySelector('em').textContent));
  assert.ok(Math.abs(shares.reduce((a, b) => a + b, 0) - 100) < 1.5, 'the shares make the whole');
  // each segment knows where it starts along the strip, so the reveal reaches its label in turn
  const starts = segs.map((s) => parseFloat(s.style.getPropertyValue('--at')));
  assert.equal(starts[0], 0);
  assert.ok(starts.every((x, i) => i === 0 || (x > starts[i - 1] && x < 1)), 'in order, inside the strip');
  const rows = () => p.$$('.sr-gt-row:not(.sr-gt-headrow) .sr-gt-game b').map((b) => b.textContent);
  assert.deepEqual(rows().slice(0, 1), ['Path of Exile'], 'most hours first');
  await p.click(p.$$('.sr-gt-headrow button').find((b) => /Last seen/.test(b.textContent)));
  assert.equal(rows()[0] === 'Old Game', false, 'the old game isn’t the latest one');
  assert.ok(p.$('.sr-gt-headrow button.on'), 'the sorted column is marked');
});

test('the statistics tab: totals that pick the chart, and every month against the one before', async () => {
  const p = await open('channel=alpha&tab=stats', { width: 1300 });
  const tiles = p.$$('.sr-stile');
  assert.ok(tiles.length >= 6);
  assert.equal(p.$('.sr-stile[aria-selected="true"] small').textContent, 'Hours streamed');
  await p.click(tiles[1]);
  assert.equal(p.$('.sr-stile[aria-selected="true"] small').textContent, 'Average viewers');
  assert.match(p.$('.chart-card .chart-title').textContent, /Avg viewers over time/);
  const months = p.$$('.sr-mtable tbody tr');
  assert.equal(months.length, 12, 'a year, then a button for the rest');
  assert.ok(p.$('.sr-monthly .sr-more'));
  assert.ok(p.$('.sr-mtable td.up, .sr-mtable td.down'), 'gains in their colours');
});

test('the rank stays on show from the last TwitchTracker day kept when its summary doesn’t come', async () => {
  const p = await open('channel=alpha', { width: 1300, summary: false });
  assert.deepEqual(p.errors, []);
  assert.match(p.$('.sr-rank').textContent, /114/);
  assert.match(p.$('.sr-profile').textContent, /Ranked #114/);
});

test('a channel SullyGnome doesn’t know still reads, and says so', async () => {
  const p = await open('channel=alpha&tab=games', { width: 375, noHistory: true });
  assert.deepEqual(p.errors, []);
  assert.deepEqual(badText(p.document), []);
  assert.match(p.document.body.textContent, /No earlier history was found/);
});

test('a stream’s own page: six figures, the chart with its games, followers and titles, its titles, games, video and clips', async () => {
  for (const width of [375, 1300]) for (const live of [false, true]) {
    const p = await open(`channel=alpha&tab=streams&stream=${yesterday}`, { width, live });
    const at = `at ${width}${live ? ', live' : ''}`;
    assert.deepEqual(p.errors, [], at);
    assert.deepEqual(badText(p.document), [], at);
    assert.ok(p.$('.sr-sp'), `the stream’s page, ${at}`);
    assert.equal(p.$('.sr-tabs [aria-selected="true"]').textContent, 'Streams', 'the header stays, on the tab it came from');
    const tiles = p.$$('.sr-sp-sum .sr-tile b').map((b) => b.textContent);
    assert.equal(tiles.length, 6, at);
    assert.equal(tiles[0], '5h00m', 'the duration');
    assert.equal(tiles[4], '+40', 'followers gained along the line');
    assert.equal(tiles[5], '+8', 'and an hour');
    assert.match(p.$('.sr-sp-when').textContent, /Started.*Ended/);
    const names = p.$$('.sr-sp-game text').map((x) => x.textContent);
    assert.deepEqual(names, ['Just Chatting', 'Path of Exile'], 'each game named along its line');
    assert.equal(p.$$('.sr-sp-game line').length, 1, 'a dashed line where the game changed');
    assert.equal(p.$$('.sr-sp-gain').length, 2, 'followers gained between points');
    assert.equal(p.$$('.sr-sp-loss').length, 1, 'and lost');
    assert.equal(p.$$('.sr-sp-title-dot').length, 2, 'a dot for each title');
    assert.match(p.$('.sr-sp-plot').textContent, /Max.*Avg/);
    assert.deepEqual(p.$$('.sr-sp-titles li span').map((x) => x.textContent), ['First title', 'Second title']);
    assert.equal(p.$$('.sr-sp-games li').length, 2);
    assert.match(p.$('.sr-sp-games').textContent, /80%/, 'the game played most of it');
    assert.equal(p.$('.sr-sp-video a.btn').getAttribute('href'), 'https://www.twitch.tv/videos/v1');
    assert.deepEqual(p.$$('.sr-sp-clips .sr-clip').map((a) => a.getAttribute('href')), ['https://www.twitch.tv/alpha/clip/r1'], 'the month’s clip made during it');
  }
});

test('a stream known only from SullyGnome says what’s missing; one that isn’t known says so', async () => {
  const p = await open(`channel=alpha&stream=${Date.UTC(2023, 0, 2, 18)}`, { width: 375 });
  assert.deepEqual(p.errors, []);
  assert.deepEqual(badText(p.document), []);
  assert.ok(p.$('.sr-sp'));
  assert.match(p.$('.sr-sp-chart').textContent, /Only this stream’s totals are known/);
  assert.match(p.$('.sr-sp-video').textContent, /no longer keeps/);
  assert.equal(p.$('.sr-sp-titles'), null, 'no titles to show');
  assert.match(p.$('.sr-sp-clips').textContent, /No popular clips/);

  const gone = await open('channel=alpha&stream=12345', { width: 375 });
  assert.match(gone.$('.sr-panel').textContent, /isn’t among the ones known/);
});

test('from a stream to the one before it, and back to the tab', async () => {
  const p = await open(`channel=alpha&tab=streams&stream=${yesterday}`, { width: 1300 });
  const [older] = p.$$('.sr-sp-nav button');
  await p.click(older);
  assert.match(p.window.location.hash, new RegExp(`stream=${now - 2 * DAY - 8 * HOUR}`));
  await p.click('.sr-sp-back');
  assert.doesNotMatch(p.window.location.hash, /stream=/);
  assert.match(p.window.location.hash, /tab=streams/);
});
