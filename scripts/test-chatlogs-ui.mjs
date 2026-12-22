import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import { JSDOM } from 'jsdom';
import { rolldown } from 'rolldown';

// Chat logs rendered in jsdom (a DOM in Node, no browser) with a fake server: the summed-up header, the year's
// calendar with its figures, every year by month, and a day's lines. How it looks still wants a look in a real browser.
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
          export { ChatLogs } from '${root}src/views/ChatLogs.tsx';
          export { h, render } from 'preact';
          export { act } from 'preact/test-utils';`;
      },
    }],
  });
  code = (await b.generate({ format: 'iife', name: 'SM', codeSplitting: false })).output[0].code;
  await b.close();
  return code;
}

/* ---------- three years of chat ---------- */

const HOUR = 3_600_000;
const year = new Date().getFullYear();
const pad = (n) => String(n).padStart(2, '0');
const months = [`${year - 2}-11`, `${year - 1}-02`, `${year - 1}-03`, `${year}-01`];
const at = (key, h, m = 0) => new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8), h, m).getTime();

/** each month: the 3rd to the 7th, 10 lines more every day, and two streams on the 7th */
const daysOf = (ym) => {
  const days = {}, streams = [];
  for (let d = 3; d <= 7; d++) {
    const k = `${ym}-${pad(d)}`;
    days[k] = (d - 2) * 10;
    streams.push([at(k, 12), at(k, 14), days[k]]);
    if (d === 7) streams.push([at(k, 20), at(k, 23), 5]);
  }
  return { month: ym, days, streams, total: 150 };
};
const linesOf = (ym) => {
  const line = (t, m) => ({ t, i: '2', u: 'who', n: 'Who', c: '', m, k: 'msg' });
  const k = `${ym}-07`;
  return [line(at(`${ym}-06`, 12), 'the sixth'), line(at(k, 12), 'hello there'), line(at(k, 12) + 5000, 'again Hello'), line(at(k, 14), 'bye'), line(at(k, 20), 'back'), line(at(k, 21, 30), 'still here'), line(at(k, 23), 'night')];
};
const who = (login, id) => ({ login, id, name: login, logo: `https://example.test/${login}.png`, banned: false, color: null });
const look = { channel: who('chan', '1'), user: who('who', '2'), sources: [{ host: 'logs.example.test', months }], optedOut: false, recorded: null, recordedDays: 0, lately: 0, months };

/* ---------- the page ---------- */

const windows = [];
after(() => windows.forEach((w) => w.close()));
const WIDTH = /\((min|max)-width:\s*([\d.]+)px\)/g;

async function open(query, { width = 375, failing = '' } = {}) {
  const src = await bundle();
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: `https://savavlad.com/#/chatlogs?${query}`, pretendToBeVisual: true, runScripts: 'outside-only' });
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
  let fail = failing;
  window.fetch = async (url) => {
    asked.push(String(url));
    const q = new URL(url, 'https://savavlad.com').searchParams, path = String(url).split('?')[0];
    const ok = (body) => ({ ok: true, status: 200, json: async () => body });
    if (path === '/api/chatlogs/lookup') return ok({ ...look });
    if (path === '/api/chatlogs/days' && q.get('month') !== fail) return ok(daysOf(q.get('month')));
    if (path === '/api/chatlogs/month') { const l = linesOf(q.get('month')); return ok({ month: q.get('month'), total: l.length, messages: l, sources: ['logs.example.test'] }); }
    if (path === '/api/chatlogs/search') return ok({ q: q.get('q'), year, more: false, messages: linesOf(`${year}-01`).filter((x) => /hello/i.test(x.m)) });
    if (path === '/api/chatlogs/emotes') return ok({ emotes: {} });
    return { ok: false, status: 500, json: async () => ({ error: 'an archive is down' }) };
  };
  window.eval(src);
  const { ChatLogs, h, render, act } = window.SM;
  const host = window.document.getElementById('app');
  const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  const show = () => act(() => render(h(ChatLogs, { query: new URLSearchParams(window.location.hash.split('?')[1]) }), host));
  window.addEventListener('hashchange', show);
  await show();
  for (let i = 0; i < 6; i++) await act(() => wait());
  const $ = (s) => window.document.querySelector(s), $$ = (s) => [...window.document.querySelectorAll(s)];
  const act2 = async (f) => { await act(f); for (let i = 0; i < 4; i++) await act(() => wait()); };
  const click = (el) => act2(() => (typeof el === 'string' ? $(el) : el).click());
  return { window, $, $$, click, does: act2, errors, asked, mend: () => (fail = ''), text: (s) => $(s)?.textContent.replace(/\s+/g, ' ').trim() };
}
const broken = (p) => ['NaN', 'undefined', '[object', 'Infinity', 'null'].filter((w) => p.window.document.body.textContent.includes(w));
const PAIR = 'channel=chan&user=who';

test('the header adds up every year, the card shows the newest one', async () => {
  for (const width of [375, 1300]) {
    const p = await open(PAIR, { width });
    assert.deepEqual(p.errors, []);
    assert.deepEqual(broken(p), []);
    const life = p.$$('.sr-life-item').map((x) => x.textContent);
    assert.match(life[0], /600.*on 20 days/);
    assert.match(life[1], /≈ 52 h.*over 24 streams/, '4 months of 5 × 2 h and one of 3 h');
    assert.match(p.text('.cl-sum'), new RegExp(`^150 messages in ${year} ?≈ 13 h in chat`));
    assert.equal(p.$$('.cal-year svg').length, 1, 'one year at a time');
    const cells = p.$$('.cal-year rect').length;
    assert.ok(cells >= 365, 'the whole year has its shape');
    const facts = p.$$('.cl-facts > div').map((x) => x.textContent);
    assert.match(facts[0], /5$/);
    assert.match(facts[2], /6$/);
    assert.match(facts[4], /50 7 Jan/);
    assert.match(facts[5], /3 h 7 Jan/);
    // on a phone the year is in two halves, and no day is drawn over another
    const spots = new Set(p.$$('.cal-year rect').map((r) => `${r.getAttribute('x')},${r.getAttribute('y')}`));
    assert.equal(spots.size, cells);
    const size = +p.$('.cal-year rect').getAttribute('width');
    assert.ok(size >= 9, `days of ${size} px at ${width}`);
  }
});

test('every year by month: a month opens its messages, a year its calendar', async () => {
  const p = await open(PAIR, { width: 1300 });
  assert.deepEqual(p.$$('.cl-years tbody th').map((x) => x.textContent), [String(year), String(year - 1), String(year - 2)]);
  assert.equal(p.$$('button.cl-m').length, 4, 'only months with something in them open');
  await p.click(p.$$('button.cl-m').find((b) => b.getAttribute('aria-label').startsWith(`February ${year - 1}`)));
  assert.match(p.window.location.hash, new RegExp(`year=${year - 1}&month=${year - 1}-02$`));
  assert.match(p.text('.cl-sum'), new RegExp(`^300 messages in ${year - 1}`));
  assert.match(p.text('#cl-log .chart-title'), /^February/);
  await p.click(p.$$('.cl-years tbody th button')[2]);
  assert.match(p.text('.cl-sum'), new RegExp(`messages in ${year - 2}`));
  await p.click('.cl-activity .cl-step button:last-child');
  assert.match(p.text('.cl-sum'), new RegExp(`messages in ${year - 1}`));
  assert.deepEqual(p.errors, []);
});

test('a day: its streams apart, a minute said once, and the arrows go to the next day with something in it', async () => {
  const p = await open(PAIR, { width: 1300 });
  await p.click('.cl-facts button');
  assert.match(p.window.location.hash, new RegExp(`day=${year}-01-07`));
  assert.ok(p.$('.cal-year rect.on'), 'outlined in the calendar');
  assert.match(p.text('#cl-log .chart-sub'), /6 messages · 2 streams · 5 h in chat/);
  assert.equal(p.$$('.cl-track i').length, 2);
  assert.equal(p.$$('.cl-stream').length, 2);
  assert.equal(p.$$('.cl-line.same').length, 1);
  assert.ok(p.$('#cl-log [aria-label="Later day"]').disabled);
  await p.click('#cl-log [aria-label="Earlier day"]');
  assert.match(p.window.location.hash, new RegExp(`day=${year}-01-06`));
  assert.equal(p.$$('.cl-line').length, 1);
  assert.deepEqual(p.errors, []);
});

test('the calendar from the keyboard: arrows walk the days, Enter opens one with messages', async () => {
  const p = await open(`${PAIR}&day=${year}-01-06`, { width: 1300 });
  const press = (key) => p.does(() => p.$('.cal-year svg').dispatchEvent(new p.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
  await press('ArrowUp');
  assert.ok(p.$('.cal-year rect.cur'));
  await press('Enter');
  assert.match(p.window.location.hash, new RegExp(`day=${year}-01-05`));
});

test('a search marks what it found, and a day in it opens', async () => {
  const p = await open(PAIR);
  const box = p.$('#cl-log input');
  await p.does(() => { box.value = 'HELLO'; box.dispatchEvent(new p.window.Event('input', { bubbles: true })); });
  await p.does(() => box.dispatchEvent(new p.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
  assert.deepEqual(p.$$('.cl-hit').map((x) => x.textContent), ['Hello', 'hello']);
  await p.click('.cl-day-open');
  assert.match(p.window.location.hash, new RegExp(`day=${year}-01-07`));
});

test('a month that can’t be read says so, and Try again reads it', async () => {
  const p = await open(PAIR, { failing: `${year}-01` });
  assert.match(p.text('.cl-activity [role="alert"]'), /an archive is down/);
  p.mend();
  await p.click('.cl-activity [role="alert"] button');
  assert.equal(p.$('.cl-activity [role="alert"]'), null);
  assert.match(p.text('.cl-sum'), /^150 messages/);
});

test('Look again reads the calendar and the month once more', async () => {
  const p = await open(PAIR);
  const n = (path) => p.asked.filter((u) => u.startsWith(`/api/chatlogs/${path}`)).length;
  const before = [n('days'), n('month')];
  await p.click('[aria-label="Look again"]');
  assert.deepEqual([n('days'), n('month')], [before[0] * 2, before[1] + 1]);
});
