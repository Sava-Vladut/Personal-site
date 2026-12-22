import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { coreOf } from '../data/emotions';
import { formatDate, parseKey } from '../lib/dates';
import { navigate } from '../lib/router';
import { useEntries, type Entry } from '../lib/store';
import { plainText } from '../lib/body';
import { previewOf } from '../lib/markdown';
import { dayMood } from '../lib/mood';
import { watchView } from '../lib/inView';
import { onCovered, pageCovered } from '../lib/covered';
import { memoryLine, momentsOf, yearCounts } from '../lib/recap';
import { count, LOCALE, t } from '../lib/i18n';
import { useHold } from './EntryMenu';
import { Sky } from './Sky';
import { Icon } from './icons';
import '../styles/recap.css';

/** The year's own colours: the worlds it was felt in most, golden hour when it has none. */
function useYearWorlds(year: number) {
  const entries = useEntries();
  return useMemo(() => {
    const y = String(year);
    const mood = dayMood(entries.filter((e) => !e.recap && e.date.startsWith(y)));
    const w = mood?.worlds ?? [];
    return w.length ? [w[0], w[1] ?? w[0], w[2] ?? w[0]] : ['joy', 'love-connection', 'hope-interest'];
  }, [entries, year]);
}

/** The drifting layers every recap wears: clouds, a warm light leaking in, dust in it, and film grain over it all. */
function Atmosphere({ worlds }: { worlds: string[] }) {
  return (
    <>
      <span class="recap-sky" aria-hidden="true"><Sky worlds={worlds} letters={worlds[0]} small /></span>
      <span class="recap-puffs" aria-hidden="true"><i /><i /><i /><i /></span>
      <span class="recap-leak" aria-hidden="true" />
      <span class="recap-motes" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i style={{ '--i': i }} />)}</span>
      <span class="recap-grain" aria-hidden="true" />
      <span class="recap-vignette" aria-hidden="true" />
    </>
  );
}

/**
 * A line from one of the year's moments at a time, a few seconds each, as if remembered: "On 14 March you wrote…".
 * Only turns while the card is on screen and nothing covers it; holds the first with reduced motion.
 */
function Memories({ moments, host }: { moments: Entry[]; host: { current: HTMLElement | null } }) {
  const lines = useMemo(() => moments.map((e) => ({ e, line: memoryLine(e) })).filter((m) => m.line), [moments]);
  const [at, setAt] = useState(() => (lines.length ? Math.floor(Math.random() * lines.length) : 0));
  useEffect(() => {
    const el = host.current;
    if (!el || lines.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let on = false, timer = 0;
    const tick = () => {
      timer = 0;
      if (!on || pageCovered() || document.hidden) return;
      setAt((n) => (n + 1) % lines.length);
      timer = window.setTimeout(tick, 7000);
    };
    const schedule = () => { if (!timer && on) timer = window.setTimeout(tick, 7000); };
    const stopView = watchView(el, (v) => { on = v; schedule(); });
    const stopCover = onCovered(schedule);
    return () => { stopView(); stopCover(); clearTimeout(timer); };
  }, [lines]);
  const m = lines[at % Math.max(1, lines.length)];
  if (!m) return null;
  const c = coreOf(m.e.emotions[0] ?? '')?.id;
  return (
    <span class="recap-memory" key={m.e.id} style={c ? { '--m': `var(--emo-${c})` } : undefined}>
      <span class="recap-memory-when">{t('On {date} you wrote', { date: formatDate(parseKey(m.e.date), { day: 'numeric', month: 'long' }) })}</span>
      <span class="recap-memory-line">“{m.line}”</span>
    </span>
  );
}

/**
 * A year's recap in the journal: above everything, larger than any note, in a sky of its own with the warm light of an
 * old photograph, showing nearly all of what it says. Every highlighted note's thread runs up into it (Threads.tsx).
 */
export function RecapCard({ e }: { e: Entry }) {
  const year = e.recap!;
  const entries = useEntries();
  const worlds = useYearWorlds(year);
  const counts = useMemo(() => yearCounts(entries, year), [entries, year]);
  const moments = useMemo(() => momentsOf(entries, year), [entries, year]);
  const { preview } = useMemo(() => previewOf(plainText(e.text), e.title, 2600), [e]);
  const hold = useHold(e, () => navigate('note/' + e.id));
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
    return el ? watchView(el, (on) => el.toggleAttribute('data-live', on)) : undefined;
  }, []);
  const stats = [
    counts.notes && count(counts.notes, 'note', 'notes'),
    counts.days && count(counts.days, 'day', 'days'),
    counts.threads && count(counts.threads, 'thread', 'threads'),
    counts.words && t('{n} words', { n: counts.words.toLocaleString(LOCALE) }),
  ].filter(Boolean);
  const style = { '--r1': `var(--emo-${worlds[0]})`, '--r2': `var(--emo-${worlds[1]})`, '--r3': `var(--emo-${worlds[2]})` };
  return (
    <div class="recap-frame">
    <span class="recap-halo" aria-hidden="true" />
    <button ref={ref} class="recap-card" style={style} {...hold}>
      <span class="recap-ring" aria-hidden="true"><i /></span>
      <Atmosphere worlds={worlds} />
      <span class="recap-head">
        <span class="recap-kicker"><Icon name="sparkles" size={14} /> {t('Your year, remembered')}</span>
        <span class="recap-year" aria-hidden="true">{year}</span>
        <span class="recap-title">{e.title.trim() || t('{year} Recap', { year })}</span>
        {stats.length > 0 && <span class="recap-stats">{stats.join(' · ')}</span>}
      </span>
      <Memories moments={moments} host={ref} />
      {preview && <span class="recap-text">{preview}</span>}
      {moments.length > 0 && (
        <span class="recap-knots" aria-hidden="true">
          {moments.map((m) => <i style={{ '--k': `var(--emo-${coreOf(m.emotions[0] ?? '')?.id ?? worlds[0]})` }} />)}
        </span>
      )}
      <span class="recap-open">{t('Open the recap')} <Icon name="chevron-right" size={16} /></span>
    </button>
    </div>
  );
}

/** The top of a recap while it's open: the same sky and light, with the year large over it. */
export function RecapBanner({ year }: { year: number }) {
  const worlds = useYearWorlds(year);
  const counts = yearCounts(useEntries(), year);
  const style = { '--r1': `var(--emo-${worlds[0]})`, '--r2': `var(--emo-${worlds[1]})`, '--r3': `var(--emo-${worlds[2]})` };
  return (
    <div class="recap-banner" style={style} data-live="">
      <Atmosphere worlds={worlds} />
      <span class="recap-kicker"><Icon name="sparkles" size={14} /> {t('Every thread of {year}, gathered in one place.', { year })}</span>
      <span class="recap-year" aria-hidden="true">{year}</span>
      {counts.notes > 0 && <span class="recap-stats">{[count(counts.notes, 'note', 'notes'), count(counts.days, 'day', 'days'), count(counts.threads, 'thread', 'threads')].join(' · ')}</span>}
    </div>
  );
}
