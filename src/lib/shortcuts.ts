// The keys that work on every page, and opening the finder (components/Finder.tsx) from anywhere.
//   Ctrl/⌘ K  find anything       /  this page's search (the finder where it has none)
//   N         a new note          ?  what the keys are
// Letters only count while nothing is being typed and nothing covers the page. Listening on the window, after a page's
// own keys (on the document or its elements): what those have taken is left alone.
import { useEffect } from 'preact/hooks';
import { pageCovered } from './covered';
import { navigate, routeName } from './router';

export type FinderAs = 'find' | 'keys';
const FIND = 'mm-find';
const SEARCH = 'mm-search';

export const openFinder = (as: FinderAs = 'find') => void dispatchEvent(new CustomEvent(FIND, { detail: as }));
export const onFinder = (cb: (as: FinderAs) => void) => {
  const f = (e: Event) => cb((e as CustomEvent<FinderAs>).detail);
  addEventListener(FIND, f);
  return () => removeEventListener(FIND, f);
};

/** For a page whose search is put away behind a button: "/" calls this to bring it out. */
export function useSearchKey(open: () => void) {
  useEffect(() => {
    const f = (e: Event) => { e.preventDefault(); open(); };
    addEventListener(SEARCH, f);
    return () => removeEventListener(SEARCH, f);
  });
}

export const typing = (el: Element | null) =>
  !!el && ((el as HTMLElement).isContentEditable || el.matches('textarea, select, input:not([type=checkbox], [type=radio], [type=range], [type=button])'));

/** Arrows, Home and End move along a row of tabs, whichever page it's on. */
function alongTabs(e: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const tab = (e.target as Element | null)?.closest?.<HTMLElement>('[role="tab"]');
  const all = tab && [...tab.closest('[role="tablist"]')?.querySelectorAll<HTMLElement>('[role="tab"]:not(:disabled)') ?? []];
  if (!tab || !all || all.length < 2) return;
  const i = all.indexOf(tab);
  const next = e.key === 'Home' ? all[0] : e.key === 'End' ? all[all.length - 1] : all[(i + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
  e.preventDefault();
  next.focus();
  next.click();
}

export function startShortcuts() {
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || routeName() === 'intro') return;
    const el = document.activeElement;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
      // in a note's own words the key is the note's
      if ((el as HTMLElement | null)?.isContentEditable) return;
      e.preventDefault(); // not the browser's own search, even when something is open over the page
      if (!pageCovered()) openFinder();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    alongTabs(e);
    if (e.defaultPrevented || e.repeat || typing(el) || pageCovered() || document.querySelector('.tt-player, [role="dialog"][aria-modal="true"]')) return;
    if (e.key === '/') {
      e.preventDefault();
      if (!dispatchEvent(new CustomEvent(SEARCH, { cancelable: true }))) return;
      const field = [...document.querySelectorAll<HTMLInputElement>('.app .search input[type="search"]')].find((x) => x.getClientRects().length);
      if (field) (field.focus(), field.select());
      else openFinder();
    } else if (e.key === '?') {
      e.preventDefault();
      openFinder('keys');
    } else if (e.key.toLowerCase() === 'n' && !e.shiftKey && routeName() !== 'note' && routeName() !== 'watch') {
      e.preventDefault();
      navigate('note/new');
    }
  };
  addEventListener('keydown', onKey);
  return () => removeEventListener('keydown', onKey);
}
