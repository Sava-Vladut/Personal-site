// What the tabs of Streamer stats share: the ranges, number and date helpers, the tooltip, the range pill, section
// heads, and the sheet a stream opens in.
import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { formatDate, keyOf, shortDate, timeLabel } from '../../lib/dates';
import { gameName, hours, watchedIn, type Analysis, type Period, type Stream, type Streamer as Data } from '../../lib/streamer';
import { compact } from '../../lib/twitch';
import { tipProps, useWidth } from '../../components/charts';
import { Icon } from '../../components/icons';
import { Sheet } from '../../components/Sheet';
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

/* ---------- one stream, in its sheet ---------- */

export function StreamSheet({ d, s, colorOf, onClose }: { d: Data; s: Stream | null; colorOf: (g: string) => string; onClose: () => void }) {
  // the sheet keeps showing its stream while it slides away
  const last = useRef<Stream | null>(null);
  if (s) last.current = s;
  const x = s ?? last.current;
  return (
    <Sheet open={!!s} onClose={onClose} title={x ? longDay(x.start) : ''}>
      {x && <StreamDetail d={d} s={x} colorOf={colorOf} />}
    </Sheet>
  );
}

/** One stream: its games along its length, each with when and how long, and its viewers when they were recorded. */
function StreamDetail({ d, s, colorOf }: { d: Data; s: Stream; colorOf: (g: string) => string }) {
  const len = Math.max(1, s.end - s.start);
  const named = (g: string) => gameName(d, g);
  return (
    <div class="sr-detail">
      <p class="sr-detail-when">
        {s.live && <span class="tw-live" aria-hidden="true" />}
        {timeLabel(s.start)}–{s.live ? t('now') : timeLabel(s.end)} · <b>{hours(len)}</b>
        {s.end - s.start > DAY / 2 && keyOf(new Date(s.start)) !== keyOf(new Date(s.end)) && ` · ${t('ends {date}', { date: day(s.end) })}`}
      </p>
      {s.title && <p class="sr-detail-title">{s.title}</p>}
      <div class="sr-strip big" aria-hidden="true">
        {s.segs.map(([g, , ms]) => <i style={{ flexGrow: ms / len, background: colorOf(g) }} />)}
      </div>
      <ul class="sr-chapters">
        {s.segs.map(([g, at, ms]) => (
          <li>
            {g && d.games[g]?.[1] ? <img class="sr-box" src={d.games[g][1]!} alt="" width={26} height={36} loading="lazy" /> : <span class="sr-box" style={{ '--c': colorOf(g) }}><Icon name="device-gamepad-2" size={14} /></span>}
            <span class="sr-chapter-text">
              <b><i class="sr-dot" style={{ background: colorOf(g) }} />{named(g)}</b>
              <small>{timeLabel(s.start + at)}–{timeLabel(s.start + at + ms)}</small>
            </span>
            <span class="sr-game-h">{hours(ms)}</span>
          </li>
        ))}
      </ul>
      {s.curve && s.curve.length > 1 && <Curve s={s} />}
      {s.avg !== undefined && (
        <p class="sr-small">
          {t('{avg} watching on average, {peak} at the peak', { avg: num(s.avg), peak: num(s.peak ?? s.avg) })}
          {' · '}{t('{n} hours watched', { n: watchedH(watchedIn(s, s.start, s.end) ?? 0) })}
        </p>
      )}
      {s.fol !== undefined && <p class="sr-small">{t('{n} followers over the stream', { n: signed(s.fol) })}</p>}
      {s.views !== undefined && <p class="sr-small">{t('{n} views of the VOD', { n: num(s.views) })}</p>}
      {s.vod && (
        <a class="btn btn-quiet sr-vod" href={`https://www.twitch.tv/videos/${s.vod}`} target="_blank" rel="noopener">
          <Icon name="player-play" size={18} /> {s.live ? t('Watch live') : t('Watch the VOD')}
        </a>
      )}
    </div>
  );
}

/** A stream's viewers over its length. */
function Curve({ s }: { s: Stream }) {
  const [ref, W] = useWidth();
  const pts = s.curve!;
  const H = 110, L = 38, R = 6, T = 8, B = 18;
  const pw = Math.max(0, W - L - R), ph = H - T - B;
  const span = Math.max(1, (s.end - s.start) / 60_000);
  const max = Math.max(1, ...pts.map((p) => p[1]));
  const x = (m: number) => L + Math.min(1, m / span) * pw;
  const y = (v: number) => T + ph - (v / max) * ph;
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  return (
    <div ref={ref} class="chart sr-curve">
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label={t('Viewers during the stream')}>
          {[0, max].map((v) => (
            <>
              <line x1={L} x2={L + pw} y1={y(v)} y2={y(v)} class="grid" />
              <text x={L - 6} y={y(v) + 4} class="tick" text-anchor="end">{compact(Math.round(v))}</text>
            </>
          ))}
          <path d={line} class="tw-line" pathLength={1} />
          {pts.map((p) => (
            <g class="tw-col" {...tipProps(() => <Tip title={timeLabel(s.start + p[0] * 60_000)} rows={[[t('Watching'), num(p[1]), true]]} />, `${timeLabel(s.start + p[0] * 60_000)}: ${num(p[1])}`)}>
              <rect x={x(p[0]) - pw / pts.length / 2} y={T} width={pw / pts.length} height={ph} fill="transparent" />
              <line x1={x(p[0])} x2={x(p[0])} y1={T} y2={T + ph} class="tw-guide" />
            </g>
          ))}
          <text x={L} y={H - 3} class="tick" text-anchor="start">{timeLabel(s.start)}</text>
          <text x={L + pw} y={H - 3} class="tick" text-anchor="end">{timeLabel(s.end)}</text>
        </svg>
      )}
    </div>
  );
}
