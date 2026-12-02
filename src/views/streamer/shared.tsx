// What the tabs of Streamer stats share: the ranges, number and date helpers, the tooltip, the range pill, section
// heads and the tiles.
import type { ComponentChildren } from 'preact';
import { formatDate, keyOf, shortDate } from '../../lib/dates';
import type { Analysis, Period, Stream, Streamer as Data } from '../../lib/streamer';
import { compact } from '../../lib/twitch';
import { Icon } from '../../components/icons';
import { LOCALE, t } from '../../lib/i18n';

export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;
/** [id, tab, name, the range in a sentence, the range before it, days] */
export const RANGES: [string, string, string, string, string, number | null][] = [
  ['7', t('7D'), t('7 days'), t('the last 7 days'), t('vs the 7 days before'), 7],
  ['30', t('1M'), t('30 days'), t('the last 30 days'), t('vs the 30 days before'), 30],
  ['90', t('3M'), t('3 months'), t('the last 3 months'), t('vs the 3 months before'), 90],
  ['180', t('6M'), t('6 months'), t('the last 6 months'), t('vs the 6 months before'), 180],
  ['365', t('1Y'), t('1 year'), t('the last year'), t('vs the year before'), 365],
  ['1095', t('3Y'), t('3 years'), t('the last 3 years'), t('vs the 3 years before'), 1095],
  ['all', t('All'), t('All time'), '', '', null],
];
export type Range = (typeof RANGES)[number];

/** Each measure keeps one colour on every tab, from the site's palette: hours red, viewers green, peaks gold… */
export const C = {
  hours: 'var(--emo-anger)',
  viewers: 'var(--emo-calm-safety)',
  peak: 'var(--emo-joy)',
  watched: 'var(--accent)',
  followers: 'var(--emo-sadness)',
  games: 'var(--emo-hope-interest)',
  days: 'var(--ink-2)',
};

export type Tab = 'overview' | 'streams' | 'games' | 'stats' | 'clips';
export const TABS: [Tab, string][] = [['overview', t('Overview')], ['streams', t('Streams')], ['games', t('Games')], ['stats', t('Statistics')], ['clips', t('Clips')]];

/** Everything a tab is handed. */
export interface Ctx {
  d: Data;
  /** the range picked */
  a: Analysis;
  /** all of it */
  all: Analysis;
  r: Range;
  /** the range in a sentence ("the last 30 days", "since 4 Oct 2016") */
  range: string;
  colorOf: (g: string) => string;
  colors: Map<string, string>;
  onRange: (id: string) => void;
  onTab: (tab: Tab) => void;
  onOpen: (s: Stream) => void;
  /** the whole history is still on its way */
  loading: boolean;
}

export const num = (n: number) => n.toLocaleString(LOCALE);
export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}`;
export const day = (ms: number) => shortDate(keyOf(new Date(ms)));
export const longDay = (ms: number) => formatDate(ms, { weekday: 'long', day: 'numeric', month: 'long' });
export const fullDay = (ms: number) => formatDate(ms, { day: 'numeric', month: 'short', year: 'numeric' });
/** viewer-ms as hours watched, short */
export const watchedH = (ms: number) => compact(Math.round(ms / HOUR));
/** a length the short way, for tight cells: 5h57m, 0h16m */
export const hm = (ms: number) => {
  const m = Math.max(0, Math.round(ms / MIN));
  return t('{h}h{m}m', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') });
};
/** a number with its sign, to so many decimals, never "−0": +2.7, −0.4, 0 */
export const fixed = (v: number, dp = 1) => {
  const r = Number(v.toFixed(dp));
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toLocaleString(LOCALE, { maximumFractionDigits: dp })}`;
};
/** a share as "+20.7%" */
export const pctText = (x: number) => `${fixed(x * 100)}%`;
/** a count the way TwitchTracker writes it in its tight cells: 430, 7.5K, 1.25M */
export const kilo = (n: number) => (Math.abs(n) >= 1e6 ? compact(n) : Math.abs(n) >= 1000 ? `${(n / 1e3).toLocaleString(LOCALE, { maximumFractionDigits: 1 })}K` : num(n));
/** how a figure moved against the one before, as a share; null when either isn't known */
export const change = (now: number | null | undefined, then: number | null | undefined, ok = true) => (ok && now != null && then ? (now - then) / then : null);

/** TwitchTracker's last word on a channel's rank and average viewers: today's summary, or the last one kept in the week before. */
export function tracked(d: Data) {
  const row = d.trackerDays?.at(-1);
  const recent = row && d.now - row[0] < 7 * DAY ? row : null;
  return { rank: d.summary?.rank ?? recent?.[1] ?? null, avg: d.summary?.avg ?? recent?.[2] ?? null };
}

/** The games of some periods, most played first. */
export function topGames(ps: Period[]) {
  const ms = new Map<string, number>();
  for (const p of ps) for (const [g, x] of p.games) ms.set(g, (ms.get(g) ?? 0) + x);
  return [...ms].sort((a, b) => b[1] - a[1]).map(([g]) => g);
}

export type TipLine = [string, ComponentChildren, boolean?] | false | null | undefined;

/**
 * A tooltip of this page: the title, then a label and its number on each line, numbers lined up on the right (the
 * measure being charted in bold), then the games, each with its colour.
 */
export function Tip({ title, rows, games }: { title: string; rows: TipLine[]; games?: [string, string, string][] }) {
  const lines = rows.filter((r): r is [string, ComponentChildren, boolean?] => !!r);
  return (
    <div class="sr-tip">
      <div class="tip-title">{title}</div>
      {lines.length > 0 && (
        <dl>
          {lines.map(([label, value, on]) => (
            <div class={on ? 'on' : ''}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      )}
      {games && games.length > 0 && (
        <ul>
          {games.map(([color, name, value]) => <li><i style={{ background: color }} /><span>{name}</span><b>{value}</b></li>)}
        </ul>
      )}
    </div>
  );
}

/** ▲ 12% or ▼ 4%, against the range before. */
export function Delta({ v, vs }: { v: number | null; vs?: string }) {
  if (v === null || !Number.isFinite(v)) return null;
  const p = Math.round(v * 100);
  if (!p) return null;
  return <em class={`sr-delta ${p > 0 ? 'up' : 'down'}`} title={vs}>{p > 0 ? '▲' : '▼'} {Math.abs(p)}%</em>;
}

/** A figure as TwitchTracker sets it: the number big and on the right, its arrow against the range before, its name in its colour. */
export function Tile({ label, value, delta, vs, color, sub, k }: { label: string; value: ComponentChildren; delta?: number | null; vs?: string; color: string; sub?: ComponentChildren; k: number }) {
  return (
    <div class="sr-tile" style={{ '--c': color, '--k': k }}>
      <b>{value}{delta !== undefined && <Delta v={delta} vs={vs} />}</b>
      <small>{label}</small>
      {sub && <span>{sub}</span>}
    </div>
  );
}

/** The ranges as a row of small links: 7 days … All time. */
export function RangeLinks({ r, onRange }: { r: Range; onRange: (id: string) => void }) {
  return (
    <div class="sr-range-links" role="tablist" aria-label={t('Time range')}>
      {RANGES.map(([id, , name]) => <button role="tab" aria-selected={id === r[0]} onClick={() => onRange(id)}>{name}</button>)}
    </div>
  );
}

/** The dates a tab reads, in a pill under the header, with the ranges beside them. */
export function RangePill({ r, from, to, onRange, loading }: { r: Range; from: number; to: number; onRange: (id: string) => void; loading: boolean }) {
  return (
    <section class="sr-rangepill wide">
      <p class="sr-dates">
        <Icon name="calendar" size={16} />
        <span>{fullDay(from)}</span><span aria-hidden="true">→</span><span>{fullDay(to)}</span>
      </p>
      <RangeLinks r={r} onRange={onRange} />
      {loading && <p class="sr-loading">{t('Loading the history…')}</p>}
    </section>
  );
}

/** A section's title, with a chevron to the tab that has more of it. */
export function SectionHead({ title, sub, to, onTab, children }: { title: string; sub?: string; to?: Tab; onTab?: (tab: Tab) => void; children?: ComponentChildren }) {
  const more = to && TABS.find((x) => x[0] === to)?.[1];
  return (
    <header class="sr-head">
      <div>
        <h3 class="chart-title">
          {title}
          {to && onTab && (
            <button class="sr-go" onClick={() => onTab(to)} aria-label={t('More in {tab}', { tab: more ?? '' })} title={t('More in {tab}', { tab: more ?? '' })}>
              <Icon name="chevron-right" size={16} stroke={2.25} />
            </button>
          )}
        </h3>
        {sub && <p class="chart-sub">{sub}</p>}
      </div>
      {children}
    </header>
  );
}

/** Coloured dots naming what a row of figures is. */
export const Key = ({ items }: { items: [string, string][] }) => (
  <p class="sr-key">{items.map(([color, label]) => <span><i style={{ background: color }} />{label}</span>)}</p>
);
