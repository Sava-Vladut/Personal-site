import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

export type RouteName = 'journal' | 'tracker' | 'people' | 'media' | 'stats' | 'settings' | 'note' | 'person' | 'book' | 'song' | 'mind' | 'map' | 'twitch' | 'streamer' | 'repos' | 'repo' | 'traps' | 'laws' | 'friends' | 'seduction' | 'status' | 'countdown' | 'games' | 'chatlogs' | 'watch' | 'tiktok' | 'workout' | 'pushups' | 'training' | 'intro';
export interface Route {
  name: RouteName;
  id?: string;
  query: URLSearchParams;
  visit: number; // increments on every navigation, so "new note" twice gives two fresh editors
}
let visits = 0;

function parse(visit = ++visits): Route {
  const [path, qs = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [head, id] = path.split('/');
  const query = new URLSearchParams(qs);
  if (head === 'note') return { name: 'note', id: id || 'new', query, visit };
  if (head === 'person') return { name: 'person', id: id || 'new', query, visit };
  if (head === 'book' && id) return { name: 'book', id, query, visit };
  if (head === 'song' && id) return { name: 'song', id, query, visit };
  if (head === 'repo' && /^gh\d+$/.test(id ?? '')) return { name: 'repo', id, query, visit };
  if (head === 'books') return { name: 'media', query, visit }; // where the shelf used to live
  if (head === 'people' && id === 'mind') return { name: 'mind', query, visit };
  if (head === 'glops' || head === 'cardwars') {
    // the games had a page each before Game statistics held both
    query.set('game', head);
    return { name: 'games', query, visit };
  }
  if (head === 'advent') return { name: 'workout', query, visit }; // the Christmas calendar, gone since 1.225.1
  if (head === 'intro') return { name: 'intro', query, visit };
  if (head === 'tiktok') return { name: 'tiktok', id: id || undefined, query, visit }; // #/tiktok/download is its download page
  if (head === 'tracker' || head === 'people' || head === 'media' || head === 'stats' || head === 'settings' || head === 'map' || head === 'twitch' || head === 'streamer' || head === 'repos' || head === 'traps' || head === 'laws' || head === 'friends' || head === 'seduction' || head === 'status' || head === 'countdown' || head === 'games' || head === 'chatlogs' || head === 'watch' || head === 'tiktok' || head === 'workout' || head === 'pushups' || head === 'training') return { name: head, query, visit };
  return { name: 'journal', query, visit };
}

/* ---------- page transitions ----------
   Tabs slide sideways toward the tab you picked; opening a note, person, stats or the mind page pushes the new page
   in from the right, and going back pops it off again. Leaving the wheel for a page dissolves the wheel into it.
   The CSS lives under "Page transitions". */

export type Motion = 'push' | 'pop' | 'tab-left' | 'tab-right' | 'fade' | 'wheel';
/** The move the next navigation asked for, instead of the one its pages would pick. */
let asked: Motion | null = null;
const TABS: RouteName[] = ['journal', 'tracker', 'people', 'media', 'workout', 'repos'];
const depth = (n: RouteName) => (n === 'note' ? 2 : TABS.includes(n) ? 0 : 1);

function motionFor(a: Route, b: Route): Motion | null {
  if (a.name === b.name) return a.id !== b.id ? 'fade' : null; // same page, new query: the page animates itself
  const da = depth(a.name), db = depth(b.name);
  if (da !== db) return db > da ? 'push' : 'pop';
  if (da === 0) return TABS.indexOf(b.name) > TABS.indexOf(a.name) ? 'tab-right' : 'tab-left';
  return 'fade';
}

// Safari's swipe-back gesture already slid the page; animating again would play it twice.
let uaAnimated = false;
addEventListener('popstate', (e) => {
  uaAnimated = !!(e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition;
});
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let transitions = 0;

/** While a page slides in, taps land on the transition's snapshot instead of the page: a touch skips the slide to its end. */
let sliding: ViewTransition | null = null;
addEventListener('pointerdown', () => sliding?.skipTransition(), { capture: true, passive: true });

/** A screen that isn't loaded yet shows a thin bar at the top (after a moment, so quick loads don't flash it). */
let waiting = 0;
function showLoading(loading: Promise<void>) {
  const root = document.documentElement;
  waiting++;
  const slow = setTimeout(() => waiting && root.setAttribute('data-loading', ''), 120);
  const done = () => {
    clearTimeout(slow);
    if (!--waiting) root.removeAttribute('data-loading');
  };
  loading.then(done, done);
}

export function useRoute(prepare?: (name: RouteName) => Promise<void> | undefined, onError?: () => void) {
  const [route, setRoute] = useState(parse);
  const current = useRef(route);
  current.current = route;
  const rendered = useRef<(() => void) | null>(null);
  const committedHash = useRef(location.hash);
  // The transition snapshots the new page as soon as it has rendered.
  useLayoutEffect(() => {
    rendered.current?.();
    rendered.current = null;
  }, [route]);
  useEffect(() => {
    let request = 0;
    const f = () => {
      const version = ++request;
      const next = parse();
      const skipMotion = uaAnimated || reduced.matches || !document.startViewTransition;
      const requestedMotion = asked;
      const hash = location.hash;
      uaAnimated = false;
      asked = null;
      const commit = () => {
        if (version !== request) return;
        committedHash.current = hash;
        const motion = skipMotion ? null : (requestedMotion ?? motionFor(current.current, next));
        if (!motion) return setRoute(next);
        const root = document.documentElement;
        const n = ++transitions;
        root.dataset.nav = motion;
        const t = document.startViewTransition(
          () =>
            new Promise<void>((done) => {
              rendered.current = done;
              setRoute(next);
              setTimeout(done, 200); // never hold the page frozen if the render is slow
            }),
        );
        sliding = t;
        const finish = () => {
          if (sliding === t) sliding = null;
          if (n !== transitions) return;
          delete root.dataset.nav;
          // The page's own entrance animations were held off while it slid in. Letting them go now would
          // play them a second time, like a refresh, so skip them to the end before the next paint.
          for (const a of document.getAnimations()) {
            const el = a.effect instanceof KeyframeEffect ? a.effect.target : null;
            if (a instanceof CSSAnimation && el?.matches('.page, .page > *')) {
              try { a.finish(); } catch {} // Infinite or canceled animations cannot be finished.
            }
          }
        };
        void t.finished.then(finish, finish);
      };
      const loading = prepare?.(next.name);
      if (!loading) return commit();
      showLoading(loading);
      void loading.then(commit, (error) => {
        if (version !== request) return;
        console.error('Could not load page', error);
        history.replaceState(history.state, '', committedHash.current || '#/');
        onError?.();
      });
    };
    addEventListener('hashchange', f);
    return () => { request++; removeEventListener('hashchange', f); };
  }, []);
  return route;
}

/** The page you're on, for things inside it that only need to know (only the app itself follows changes, so only it animates them). */
export const routeName = () => parse(0).name;

/** Whether pages change with a transition here, rather than at once. */
export const transitionsOn = () => !!document.startViewTransition && !reduced.matches;

/** What the page being left wants back when "back" returns to it (its search, how far down its list goes). */
let keeping: (() => Record<string, unknown>) | null = null;

/** While a page is up: what it keeps in its history entry as you go on from it, there for it as it comes back. */
export function keepOnLeave(keep: () => Record<string, unknown>) {
  keeping = keep;
  return () => void (keeping === keep && (keeping = null));
}

/** What the page kept the last time it was left from this history entry, if anything. */
export const kept = <T>(key: string): Partial<T> => (history.state?.mmKept?.[key] ?? {}) as Partial<T>;

/**
 * In-app navigation. Entries are tagged so goBack() knows whether "back" stays inside the app, and the page being left
 * keeps where it was scrolled to (app.tsx scrolls back there).
 */
export function navigate(to: string, replace = false, motion?: Motion) {
  // An open sheet's history entries go first: its closing as the page goes would otherwise pop the new page back off.
  const open = !replace && history.state?.mmSheet;
  if (open) {
    addEventListener('popstate', () => navigate(to, false, motion), { once: true });
    if (!pops) history.go(-open); // else the sheets already closing are popping their entries
    return;
  }
  asked = motion ?? null;
  const hash = '#/' + to.replace(/^[#/]+/, '');
  if (replace) history.replaceState({ mmInApp: history.state?.mmInApp }, '', hash);
  else {
    if (!history.state?.mmSheet) history.replaceState({ ...history.state, mmY: scrollY, mmKept: keeping?.() }, '');
    history.pushState({ mmInApp: 1 }, '', hash);
  }
  dispatchEvent(new HashChangeEvent('hashchange'));
}

/** Navigates once an open sheet has finished closing — its history entry popping would otherwise undo it. */
export function navigateAfterSheet(to: string, motion?: Motion) {
  if (history.state?.mmSheet) addEventListener('popstate', () => navigate(to, false, motion), { once: true });
  else navigate(to, false, motion);
}

export function goBack(fallback = '') {
  if (history.state?.mmInApp) history.back();
  else navigate(fallback, true);
}

/* ---------- back button closes sheets ----------
   Each open sheet pushes a history entry; the Android/browser back button pops it and closes the
   sheet instead of leaving the page. Closing a sheet from the UI pops its entry too. */

const closers: Array<() => void> = [];

addEventListener('popstate', (e) => {
  const depth = (e.state && e.state.mmSheet) || 0;
  while (closers.length > depth) closers.pop()!();
});

// Entries of sheets closed this tick, popped together at the end of it. A sheet opening in the
// same tick (one sheet handing over to another) takes one over instead: history.back() is async,
// and its late popstate would otherwise close the new sheet as soon as it opened.
let pops = 0;

export function pushBack(close: () => void) {
  closers.push(close);
  if (pops) {
    pops--;
    history.replaceState({ ...history.state, mmSheet: closers.length }, '');
  } else history.pushState({ ...history.state, mmSheet: closers.length }, '');
  return () => {
    const i = closers.indexOf(close);
    if (i === -1) return; // already closed by the back button
    closers.splice(i, 1);
    if (!pops++) queueMicrotask(() => {
      const n = pops;
      pops = 0;
      if (n) history.go(-n);
    });
  };
}
