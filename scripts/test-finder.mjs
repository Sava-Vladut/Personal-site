import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import { JSDOM } from 'jsdom';
import { rolldown } from 'rolldown';

// Find anything (components/Finder.tsx), the search field and the keys that work on every page (lib/shortcuts.ts), in
// jsdom on the real store with an in-memory db.
const root = new URL('..', import.meta.url).pathname;
const dbStub = `
  const kv = new Map();
  const done = (v) => Promise.resolve(v);
  export const onBlocked = () => {};
  export const db = { update: async (k, f) => { const v = f(kv.get(k)); kv.set(k, v); return v; }, reconcileEntries: async () => {},
    all: () => done([]), put: () => done(), putMany: () => done(), del: () => done(), clear: () => done(), get: (k) => done(kv.get(k)), set: (k, v) => (kv.set(k, v), done()),
    photo: () => done(undefined), photos: () => done([]), photoIds: () => done([]), putPhotos: () => done(), delPhotos: () => done(), clearPhotos: () => done() };`;
const entry = `
  export { default as Finder } from '${root}src/components/Finder.tsx';
  export { SearchField } from '${root}src/components/SearchField.tsx';
  export * as keys from '${root}src/lib/shortcuts.ts';
  export * as store from '${root}src/lib/store.ts';
  export { h, render } from 'preact';`;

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
      if (/\/Sky$/.test(id)) return '\0sky';
    },
    load(id) {
      if (id === '\0css' || id === '\0worker') return 'export default {};';
      if (id === '\0db') return dbStub;
      if (id === '\0sky') return 'export const RAMPS = {}; export function Sky() { return null; }';
      if (id === '\0smoke:entry') return entry;
      if (id.endsWith('/src/lib/i18n.ts')) return readFileSync(id, 'utf8').replace("await import('../data/ro')", 'null');
    },
  }],
});
const code = (await b.generate({ format: 'esm', codeSplitting: false })).output[0].code;
await b.close();

const dom = new JSDOM('<!doctype html><div id="app" class="app"></div>', { url: 'https://x.test/#/people', pretendToBeVisual: true });
const w = dom.window;
after(() => w.close());
const give = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
give('window', w);
for (const k of ['document', 'location', 'history', 'localStorage', 'HTMLElement', 'HTMLInputElement', 'HTMLImageElement', 'Element', 'Node', 'Event', 'CustomEvent', 'KeyboardEvent', 'HashChangeEvent', 'MutationObserver']) give(k, w[k]);
for (const k of ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'addEventListener', 'removeEventListener', 'dispatchEvent']) give(k, w[k].bind(w));
class Observer { observe() {} unobserve() {} disconnect() {} }
give('IntersectionObserver', Observer);
give('ResizeObserver', Observer);
give('CSSAnimation', class {});
give('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
give('CSS', { supports: () => false });
give('scrollTo', () => {});
give('scrollY', 0);
give('BroadcastChannel', undefined); // it would keep Node running
give('fetch', async () => { throw new Error('offline'); });
Object.assign(w.Element.prototype, { scrollIntoView() {}, scrollTo() {}, getAnimations: () => [], getClientRects: () => [1] });

const { h, render, Finder, SearchField, keys, store } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const app = $('#app');
const type = (value) => {
  const el = $('.finder input');
  el.value = value;
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
};
const press = (key, more = {}, el = document.activeElement ?? document.body) => {
  const e = new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
  el.dispatchEvent(e);
  return e;
};

test('the finder: pages with nothing typed, then people, notes and Learn, opened with Enter', async () => {
  await store.init();
  await store.savePerson({ ...store.blankPerson(), name: 'Ioană Marin', relation: 'Friend' });
  const note = { ...store.blankEntry('note'), title: 'A walk', text: 'We met ioana by the lake' };
  await store.saveEntry(note);
  let closed = 0;
  render(h(Finder, { as: 'find', onClose: () => closed++ }), app);
  await wait();
  assert.ok($$('.fd-row').some((x) => x.textContent.includes('Stats')), 'the pages are offered first');
  type('ioana');
  await wait();
  const rows = $$('.fd-row').map((x) => x.textContent);
  assert.ok(rows[0].includes('Ioană Marin'), 'accents don’t matter, and the closest match is first');
  assert.ok(rows.some((x) => x.includes('A walk')), 'a note is found by its words');
  assert.ok($('.fd-row').matches('.is-active.is-private'));
  type('halo');
  await wait(400);
  assert.ok($$('.fd-row').some((x) => x.getAttribute('href').startsWith('#/traps?open=')), 'Learn is found too');
  type('zzzz');
  await wait();
  assert.ok($('.finder .empty-note .btn'), 'nothing found offers a way on');
  type('walk');
  await wait();
  press('Enter', {}, $('.finder input'));
  assert.equal(closed, 1);
  render(h(Finder, { as: null, onClose() {} }), app);
  await wait(300);
  assert.equal(location.hash, `#/note/${note.id}`);
  render(null, app);
});

test('the search field: a ✕ once something is typed, and Escape clears it', () => {
  let v = 'abc';
  const draw = () => render(h(SearchField, { value: v, label: 'Search', onInput: (x) => { v = x; draw(); } }), app);
  draw();
  press('Escape', {}, $('.search input'));
  assert.equal(v, '');
  assert.equal($('.search-clear'), null);
  v = 'x';
  draw();
  $('.search-clear').click();
  assert.equal(v, '');
  render(null, app);
});

test('the keys: / finds the field, letters typed stay letters, tabs move with the arrows', () => {
  history.replaceState(null, '', '#/people');
  const stop = keys.startShortcuts();
  const asked = [];
  const off = keys.onFinder((as) => asked.push(as));
  press('/');
  assert.deepEqual(asked, ['find'], 'a page without a search opens the finder');
  press('?');
  press('k', { ctrlKey: true });
  assert.deepEqual(asked, ['find', 'keys', 'find']);
  const tabs = h('div', { role: 'tablist' }, h('button', { role: 'tab', id: 'one' }), h('button', { role: 'tab', id: 'two' }));
  render(h('div', null, h(SearchField, { value: '', label: 'Search', onInput() {} }), tabs), app);
  press('/');
  assert.equal(document.activeElement, $('.search input'));
  assert.equal(press('n').defaultPrevented, false, 'an n in a field is an n');
  assert.equal(location.hash, '#/people');
  $('#one').focus();
  press('ArrowRight');
  assert.equal(document.activeElement.id, 'two');
  document.documentElement.classList.add('sheet-open');
  assert.equal(press('k', { ctrlKey: true }).defaultPrevented, true, 'the browser’s own search stays shut');
  assert.equal(asked.length, 3, 'but nothing opens over a sheet');
  document.documentElement.classList.remove('sheet-open');
  $('#two').blur();
  press('n');
  assert.equal(location.hash, '#/note/new');
  off();
  stop();
  render(null, app);
});
