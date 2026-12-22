import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { WheelNode } from '../data/wheel';
import { navigateAfterSheet } from '../lib/router';
import { useBooks, useEntries, usePeople, useRepos, useSongs, type Entry } from '../lib/store';
import { score, searchKey } from '../lib/mentions';
import { loadRefs, suggestRefs, type Ref } from '../lib/refs';
import { haystack, warmSearch } from '../lib/search';
import { noteLabel } from '../lib/links';
import { useWheel } from '../lib/wheelLayout';
import type { FinderAs } from '../lib/shortcuts';
import { formatDate, parseKey } from '../lib/dates';
import { t } from '../lib/i18n';
import { ADD } from './AddMenu';
import { BookCover } from './books';
import { Icon, type UiName } from './icons';
import { Avatar } from './people';
import { SearchField } from './SearchField';
import { Sheet } from './Sheet';
import '../styles/finder.css';

interface Hit { key: string; to: string; title: string; sub?: string; pic: ComponentChildren; s: number; private?: boolean }
interface Group { title: string; hits: Hit[] }

/** How many of each kind are shown. */
const MAX = 5;
const pic = (name: UiName, hue?: string) => <span class="fd-pic" style={hue ? { '--c': `var(--emo-${hue})` } : undefined}><Icon name={name} size={18} /></span>;

const best = (hits: Hit[], n = MAX) => hits.sort((a, b) => b.s - a.s).slice(0, n);

const KEYS: [string[], string][] = [
  [['Ctrl', 'K'], t('Find anything')],
  [['/'], t('Search this page')],
  [['N'], t('New note')],
  [['←', '→'], t('Move along tabs')],
  [['Esc'], t('Clear or close')],
  [['?'], t('These shortcuts')],
];

/**
 * Find anything: pages, people, books, music, repos, notes and what's under Learn, in one list. Opened with Ctrl/⌘ K, from
 * the sidebar or from the wheel (lib/shortcuts.ts). With nothing typed it offers things to add and the pages.
 */
export default function Finder({ as, onClose }: { as: FinderAs | null; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [keyed, setKeyed] = useState(false);
  const [refs, setRefs] = useState<Ref[] | null>(null);
  const [art, setArt] = useState<Ref[] | null>(null);
  const rows = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const open = as === 'find';
  const wheel = useWheel();
  const people = usePeople(), books = useBooks(), songs = useSongs(), repos = useRepos(), entries = useEntries();

  useEffect(() => {
    if (!open) return;
    setQ(''), setActive(0), setKeyed(false);
    return warmSearch(entries);
  }, [open]);
  // what's under Learn is big, so it's fetched only once something is typed; offline without it, the rest still finds
  const wants = open && q.trim().length > 1;
  useEffect(() => {
    if (!wants) return;
    if (!refs) loadRefs().then(setRefs, () => {});
    if (!art) import('../data/seduction').then((m) => setArt(m.ENTRIES.map((x): Ref => ({
      kind: 'trap', id: x.id, name: x.title, sub: '', line: x.line, hue: m.groupOf(x).hue, to: `seduction?open=${x.id}`, mark: x.id,
    }))), () => {});
  }, [wants]);

  const pages = useMemo<WheelNode[]>(() => wheel.flatMap((n) => (n.kids ? n.kids.map((k) => ({ ...k, hue: k.hue ?? n.hue })) : [n])), [wheel]);

  const groups = useMemo<Group[]>(() => {
    if (!open) return [];
    const page = (n: WheelNode, s = 0): Hit => ({ key: `p${n.id}`, to: n.to ?? '', title: n.name, sub: n.sub, pic: pic(n.icon, n.hue), s });
    const needle = searchKey(q);
    if (!needle) return [
      { title: t('Add'), hits: ADD.map((n) => ({ ...page(n), key: `a${n.id}` })) },
      { title: t('Go to'), hits: pages.map((n) => page(n)) },
    ];
    const least = needle.length < 3 ? 2 : 1; // a letter or two only matches the start of a word
    const pick = <T,>(list: T[], words: (x: T) => string[], hit: (x: T, s: number) => Hit) => best(list.flatMap((x) => {
      const s = score(needle, ...words(x));
      return s >= least ? [hit(x, s)] : [];
    }));
    const words = q.trim().toLowerCase().split(/\s+/);
    const notes: Hit[] = [];
    if (needle.length > 1) for (const e of entries) {
      const title = noteLabel(e);
      const s = score(needle, title);
      if (s < least && !words.every((w) => haystack(e).includes(w))) continue;
      notes.push({ key: `n${e.id}`, to: `note/${e.id}`, title: nameOf(e, title), sub: formatDate(parseKey(e.date), { day: 'numeric', month: 'long', year: 'numeric' }), pic: pic(e.kind === 'note' ? 'notebook' : 'mood-smile'), s: e.title.trim() ? s : Math.min(s, 1), private: true });
    }
    const learn = [...suggestRefs(q, refs), ...suggestRefs(q, art)].map(([s, r]): Hit => ({ key: r.to, to: r.to, title: r.name, sub: r.line, pic: pic('sparkles', r.hue), s }));
    const all: Group[] = [
      { title: t('Pages'), hits: pick([...pages, ...ADD.map((n) => ({ ...n, id: `add-${n.id}`, name: n.id === 'check-in' ? t('Check in') : `${t('Add')}: ${n.name}` }))], (n) => [n.name], page) },
      { title: t('People'), hits: pick(people, (p) => [p.name, p.relation], (p, s) => ({ key: p.id, to: `person/${p.id}`, title: p.name || t('Untitled'), sub: p.relation, pic: <Avatar p={p} size={36} />, s, private: true })) },
      { title: t('Books'), hits: pick(books, (b) => [b.title, b.authors], (b, s) => ({ key: b.id, to: `book/${b.id}`, title: b.title, sub: b.authors, pic: <span class="fd-cover"><BookCover b={b} width={28} /></span>, s })) },
      { title: t('Music'), hits: pick(songs, (x) => [x.music.title, x.music.sub ?? ''], (x, s) => ({ key: x.id, to: `song/${x.id}`, title: x.music.title, sub: x.music.sub, pic: x.music.image ? <img class="fd-pic" src={x.music.image} width={36} height={36} alt="" loading="lazy" /> : pic('vinyl'), s })) },
      { title: t('Repos'), hits: pick(repos, (r) => [r.name.split('/').pop() ?? '', r.name], (r, s) => ({ key: r.id, to: `repo/${r.id}`, title: r.name.split('/').pop() ?? r.name, sub: r.description, pic: pic('git-branch', 'calm-safety'), s })) },
      { title: t('Journal'), hits: best(notes, 8) },
      { title: t('Learn'), hits: best(learn) },
    ];
    // the group with the closest match comes first, so Enter opens what was meant; the usual order otherwise
    return all.filter((g) => g.hits.length).sort((a, b) => Math.floor(b.hits[0].s) - Math.floor(a.hits[0].s));
  }, [open, q, pages, people, books, songs, repos, entries, refs, art]);
  const flat = groups.flatMap((g) => g.hits);

  const go = (h: Hit) => {
    // the page changes once this sheet's own history entry has gone
    if (h.to.includes('open=') || location.hash !== `#/${h.to}`) navigateAfterSheet(h.to);
    onClose();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = Math.max(0, Math.min(flat.length - 1, active + (e.key === 'ArrowDown' ? (keyed || q ? 1 : 0) : -1)));
      setActive(n), setKeyed(true);
      rows.current?.querySelector(`[data-i="${n}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && flat[active] && (q.trim() || keyed)) {
      e.preventDefault();
      go(flat[active]);
    }
  };

  let i = 0;
  return (
    <>
      <Sheet open={open} onClose={onClose} title={t('Find anything')} tall class="finder">
        <div class="fd-top">
          <SearchField value={q} onInput={(v) => { setQ(v); setActive(0); rows.current?.closest('.sheet-body')?.scrollTo({ top: 0 }); }} label={t('Search pages, people, notes, books and music')} autoFocus inputRef={field} onKeyDown={onKey} />
        </div>
        {!flat.length && (
          <div class="empty-note center">
            <p>{t('Nothing matches “{q}”.', { q: q.trim() })}</p>
            <button class="btn btn-quiet" onClick={() => { setQ(''); field.current?.focus(); }}>{t('Clear search')}</button>
          </div>
        )}
        <div class="fd-groups" ref={rows}>
          {groups.map((g) => (
            <section key={g.title} aria-label={g.title}>
              <h3 class="fd-head">{g.title}</h3>
              <div class={!q.trim() ? 'fd-rows fd-places' : 'fd-rows'}>
                {g.hits.map((h) => {
                  const at = i++;
                  return (
                    <a key={h.key} data-i={at} href={`#/${h.to}`} class={`fd-row${at === active && (q.trim() || keyed) ? ' is-active' : ''}${h.private ? ' is-private' : ''}`}
                      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(h); }}>
                      {h.pic}
                      <span class="fd-main">
                        <span class="fd-title">{h.title}</span>
                        {h.sub && q.trim() && <span class="fd-sub">{h.sub}</span>}
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </Sheet>
      <Sheet open={as === 'keys'} onClose={onClose} title={t('Keyboard shortcuts')}>
        <dl class="fd-keys">
          {KEYS.map(([keys, what]) => <div key={what}><dt>{what}</dt><dd>{keys.map((k) => <kbd key={k}>{k === 'Ctrl' && /Mac|iP/.test(navigator.platform) ? '⌘' : k}</kbd>)}</dd></div>)}
        </dl>
      </Sheet>
    </>
  );
}

const nameOf = (e: Entry, title: string) => (e.kind === 'checkin' && !e.title.trim() && !e.text.trim() ? t('Check-in') : title);
