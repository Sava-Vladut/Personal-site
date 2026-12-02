// Streamer stats, Statistics: the range's totals, each one opening a zoomable chart of it, the followers recorded
// here, and every month set against the month before.
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { formatDate } from '../../lib/dates';
import { gameName, hours, knownFrom, monthRows, overTime, sums, unitFor, type Period, type Unit, type Streamer as Data } from '../../lib/streamer';
import { compact } from '../../lib/twitch';
import { ChartCard, LegendItem, barPath, hideTip, tipProps, useWidth } from '../../components/charts';
import { Icon } from '../../components/icons';
import { LOCALE, count, t } from '../../lib/i18n';
import { C, DAY, HOUR, RangePill, Tip, day, fixed, fullDay, longDay, num, pctText, signed, topGames, type Ctx } from './shared';

export function StatsTab(x: Ctx) {
  const { d, a, r, onRange, loading, colorOf } = x;
  const [metric, setMetric] = useState<Metric>('hours');
  return (
    <>
      <RangePill r={r} from={a.from} to={d.now} onRange={onRange} loading={loading} />
      <OverTime key={`${r[0]}-${r[5] ? '' : a.from}`} d={d} from={a.from} metric={metric} colorOf={colorOf} tiles={<StatTiles {...x} metric={metric} onMetric={setMetric} />} />
      <Followers d={d} from={a.from} />
      <Monthly {...x} />
    </>
  );
}

/** The range's totals as tiles across the chart's top; the one picked is the one charted. */
function StatTiles({ d, a, r, metric, onMetric }: Ctx & { metric: Metric; onMetric: (m: Metric) => void }) {
  const cur = useMemo(() => sums(d, a.from, d.now), [d, a.from]);
  // TwitchTracker's month stands in for viewers nobody counted here
  const s = !cur.recorded && r[5] === 30 ? d.summary : null;
  const pick = (mine: number | null, theirs: number | null | undefined) => (s && theirs != null ? theirs : mine);
  const avg = pick(cur.avg, s?.avg), peak = pick(cur.peak, s?.peak), watched = pick(cur.watched, s?.hoursWatched), gained = pick(cur.gained, s?.followers);
  const tiles: [Metric, string, string, string][] = [
    ['hours', t('Hours streamed'), C.hours, num(Math.round(a.total / HOUR))],
    ['avg', t('Average viewers'), C.viewers, avg !== null ? num(avg) : '—'],
    ['peak', t('Peak viewers'), C.peak, peak !== null ? num(peak) : '—'],
    ['watched', t('Hours watched'), C.watched, watched !== null ? compact(watched) : '—'],
    ['gained', t('Followers gained'), C.followers, gained !== null ? signed(gained) : '—'],
    ['streams', t('Streams'), C.days, num(a.count)],
  ];
  if (a.vodViews) tiles.push(['views', t('VOD views'), C.games, compact(a.vodViews.views)]);
  return (
    <div class="sr-stiles" role="tablist" aria-label={t('Measure')}>
      {tiles.map(([id, name, color, value], i) => (
        <button role="tab" class="sr-stile" aria-selected={metric === id} style={{ '--c': color, '--k': i }} onClick={() => onMetric(id)}>
          <small>{name}</small>
          <b>{value}</b>
        </button>
      ))}
    </div>
  );
}

/** Every month since the first thing known, newest first, each against the month before it. */
function Monthly({ d }: Ctx) {
  const rows = useMemo(() => monthRows(d), [d]);
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, 12);
  const tone = (v: number | null) => (v === null || Math.abs(v) < 1e-9 ? '' : v > 0 ? 'up' : 'down');
  const h1 = (ms: number) => (ms / HOUR).toLocaleString(LOCALE, { maximumFractionDigits: ms / HOUR < 100 ? 1 : 0 });
  const signedH = (ms: number) => fixed(ms / HOUR, Math.abs(ms / HOUR) < 100 ? 1 : 0);
  const per = (v: number) => fixed(v);
  return (
    <section class="card sr-block sr-monthly wide">
      <header class="sr-head">
        <div>
          <h3 class="chart-title">{t('Monthly stats breakdown')}</h3>
          <p class="chart-sub">{t('{n}, newest first, each set against the month before', { n: count(rows.length, 'month', 'months') })}</p>
        </div>
      </header>
      <div class="table-wrap sr-mtable-wrap">
        <table class="sr-mtable">
          <thead>
            <tr>
              <th>{t('Month')}</th>
              <th>{t('Avg viewers')}</th><th>{t('Gain')}</th><th>{t('% gain')}</th>
              <th>{t('Peak viewers')}</th>
              <th>{t('Hours streamed')}</th><th>{t('Gain')}</th><th>{t('% gain')}</th>
              <th>{t('Followers gained')}</th><th>{t('Per hour')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr>
                <th scope="row">{formatDate(m.start, { month: 'short', year: 'numeric' })}</th>
                <td>{m.avg !== null ? num(m.avg) : '—'}</td>
                <td class={tone(m.avgGain)}>{m.avgGain !== null ? signed(m.avgGain) : '—'}</td>
                <td class={tone(m.avgPct)}>{m.avgPct !== null ? pctText(m.avgPct) : '—'}</td>
                <td>{m.peak !== null ? num(m.peak) : '—'}</td>
                <td>{h1(m.ms)}</td>
                <td class={tone(m.msGain)}>{m.msGain !== null ? signedH(m.msGain) : '—'}</td>
                <td class={tone(m.msPct)}>{m.msPct !== null ? pctText(m.msPct) : '—'}</td>
                <td class={tone(m.gained)}>{m.gained !== null ? signed(m.gained) : '—'}</td>
                <td class={tone(m.perHour)}>{m.perHour !== null ? per(m.perHour) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 12 && (
        <button class="btn btn-quiet btn-s sr-more" onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {n}', { n: rows.length })}</button>
      )}
    </section>
  );
}

type Metric = 'hours' | 'watched' | 'avg' | 'peak' | 'streams' | 'views' | 'gained';
const METRIC_NAMES: [Metric, string][] = [
  ['hours', t('Hours streamed')], ['watched', t('Hours watched')], ['avg', t('Avg viewers')], ['peak', t('Peak viewers')],
  ['streams', t('Streams')], ['views', t('VOD views')], ['gained', t('Followers gained')],
];
/** the closest a zoom goes */
const MIN_SPAN = 2 * DAY;

/** Everything known in the range, a day, week or month at a time, one measure at a time, to zoom into and pan along. */
function OverTime({ d, from, metric, colorOf, tiles }: { d: Data; from: number; metric: Metric; colorOf: (g: string) => string; tiles: ComponentChildren }) {
  const to = d.now;
  const [view, setViewNow] = useState<[number, number]>([from, to]);
  // a drag, pinch or wheel moves the view many times a frame: the last of them is drawn, once a frame
  const pending = useRef<[number, number] | null>(null);
  const frame = useRef(0);
  const setView = (v: [number, number]) => {
    pending.current = v;
    frame.current ||= requestAnimationFrame(() => {
      frame.current = 0;
      if (pending.current) setViewNow(pending.current);
    });
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const [a, b] = view;
  const unit = unitFor(b - a);
  const ps = useMemo(() => overTime(d, a, b, unit), [d, a, b, unit]);
  const known = useMemo(() => knownFrom(d), [d]);
  const whole = b - a >= to - from - 1;

  /** A stretch kept inside the range and no shorter than MIN_SPAN, its middle kept where it can be. */
  const fit = (na: number, nb: number): [number, number] => {
    const full = to - from;
    const span = Math.min(full, Math.max(Math.min(MIN_SPAN, full), nb - na));
    const start = Math.max(from, Math.min((na + nb) / 2 - span / 2, to - span));
    return [start, start + span];
  };
  const zoom = (k: number, at = (a + b) / 2) => setView(fit(at - (at - a) * k, at + (b - at) * k));
  const pan = (k: number) => setView(fit(a + (b - a) * k, b + (b - a) * k));

  const named = (g: string) => gameName(d, g);
  const label = (p: Period) =>
    unit === 'month' ? formatDate(p.start, { month: 'long', year: 'numeric' }) : unit === 'week' ? t('Week of {date}', { date: day(p.start) }) : longDay(p.start);
  const value = (p: Period) => (metric === 'hours' ? p.ms / HOUR : metric === 'streams' ? p.streams : p[metric]);
  const fmt = (v: number) =>
    metric === 'hours' ? hours(v * HOUR) : metric === 'gained' ? signed(v) : metric === 'watched' || metric === 'views' ? compact(v) : num(v);
  const shown = ps.filter((p) => p.end > a && p.start < b);
  const known_ = shown.map(value).filter((v): v is number => v !== null);
  const units = { day: t('Each day'), week: t('Each week'), month: t('Each month') };

  return (
    <ChartCard
      wide
      title={t('{measure} over time', { measure: METRIC_NAMES.find((m) => m[0] === metric)![1] })}
      sub={`${units[unit]} · ${day(a)} – ${day(b)}`}
      table={{
        head: [unit === 'month' ? t('Month') : unit === 'week' ? t('Week') : t('Day'), t('Hours'), t('Streams'), t('Hours watched'), t('Avg viewers'), t('Peak'), t('VOD views'), t('Followers gained'), t('Rank')],
        rows: shown.map((p) => [label(p), p.ms ? hours(p.ms) : '—', p.streams || '—', p.watched !== null ? num(p.watched) : '—', p.avg !== null ? num(p.avg) : '—',
          p.peak !== null ? num(p.peak) : '—', p.views !== null ? num(p.views) : '—', p.gained !== null ? signed(p.gained) : '—', p.rank !== null ? `#${num(p.rank)}` : '—']).reverse(),
      }}
    >
      {tiles}
      <div class="sr-zoombar">
        <span class="sr-zoom-hint">{whole ? t('Drag across the chart to zoom in') : t('{a} – {b}', { a: fullDay(a), b: fullDay(b) })}</span>
        <span class="sr-zoom-btns">
          <button class="icon-btn small" onClick={() => pan(-0.5)} disabled={a <= from} aria-label={t('Earlier')} title={t('Earlier')}><Icon name="chevron-left" size={18} /></button>
          <button class="icon-btn small" onClick={() => pan(0.5)} disabled={b >= to} aria-label={t('Later')} title={t('Later')}><Icon name="chevron-right" size={18} /></button>
          <button class="icon-btn small" onClick={() => zoom(2)} disabled={whole} aria-label={t('Zoom out')} title={t('Zoom out')}><Icon name="zoom-out" size={18} /></button>
          <button class="icon-btn small" onClick={() => zoom(0.5)} disabled={b - a <= MIN_SPAN} aria-label={t('Zoom in')} title={t('Zoom in')}><Icon name="zoom-in" size={18} /></button>
          <button class="icon-btn small" onClick={() => setView([from, to])} disabled={whole} aria-label={t('Show the whole range')} title={t('Show the whole range')}><Icon name="arrow-back-up" size={18} /></button>
        </span>
      </div>
      <ZoomPlot view={view} unit={unit} ps={ps} metric={metric} value={value} fmt={fmt} label={label} known={known}
        colorOf={colorOf} named={named} onView={(na, nb) => setView(fit(na, nb))} onZoom={zoom} onReset={() => setView([from, to])} empty={!known_.length} />
      {!whole && <MiniMap d={d} from={from} to={to} view={view} onView={(na, nb) => setView(fit(na, nb))} />}
      {metric === 'hours' && (
        <div class="legend">
          {topGames(shown).slice(0, 8).map((g) => <LegendItem color={colorOf(g)} label={named(g)} />)}
        </div>
      )}
    </ChartCard>
  );
}

/**
 * The bars, laid out by time so they move with the zoom: drag across to zoom into a stretch, pinch or Ctrl+scroll to
 * zoom around a point, scroll sideways to pan, double-click to see the whole range again.
 */
function ZoomPlot({ view, unit, ps, metric, value, fmt, label, known, colorOf, named, onView, onZoom, onReset, empty }: {
  view: [number, number]; unit: Unit; ps: Period[]; metric: Metric; value: (p: Period) => number | null; fmt: (v: number) => string; label: (p: Period) => string;
  known: number | null; colorOf: (g: string) => string; named: (g: string) => string; onView: (a: number, b: number) => void;
  onZoom: (k: number, at: number) => void; onReset: () => void; empty: boolean;
}) {
  const [ref, W] = useWidth();
  const [a, b] = view;
  const H = 230, L = 46, R = 6, T = 10, B = 22;
  const pw = Math.max(0, W - L - R), ph = H - T - B;
  const x = (ms: number) => L + ((ms - a) / (b - a)) * pw;
  const msAt = (px: number) => a + ((px - L) / (pw || 1)) * (b - a);
  const clip = useMemo(() => `sr-clip-${Math.random().toString(36).slice(2)}`, []);

  const vals = ps.map(value);
  const inView = vals.filter((v, i): v is number => v !== null && ps[i].end > a && ps[i].start < b);
  const hi = Math.max(metric === 'gained' ? 0 : 1, ...inView), lo = Math.min(0, ...inView);
  const y = (v: number) => T + ((hi - v) / (hi - lo || 1)) * ph;

  // what a drag or a pinch is doing
  const gesture = useRef<{ pts: Map<number, number>; x0: number; brushing: boolean; pinch: { d0: number; at: number; span: number } | null }>({ pts: new Map(), x0: 0, brushing: false, pinch: null });
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const px = (e: MouseEvent) => e.clientX - (ref.current?.getBoundingClientRect().left ?? 0);
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const g = gesture.current;
    g.pts.set(e.pointerId, px(e));
    if (g.pts.size === 2) {
      const [p, q] = [...g.pts.values()];
      g.pinch = { d0: Math.max(10, Math.abs(p - q)), at: msAt((p + q) / 2), span: b - a };
      g.brushing = false;
      setBrush(null);
      ref.current?.setPointerCapture(e.pointerId);
    } else if (g.pts.size === 1) {
      g.x0 = px(e);
      g.brushing = false;
      g.pinch = null;
    }
  };
  const move = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g.pts.has(e.pointerId)) return;
    const at = px(e);
    g.pts.set(e.pointerId, at);
    if (g.pinch && g.pts.size === 2) {
      const [p, q] = [...g.pts.values()];
      const span = g.pinch.span * (g.pinch.d0 / Math.max(10, Math.abs(p - q)));
      const start = g.pinch.at - (((p + q) / 2 - L) / (pw || 1)) * span;
      onView(start, start + span);
      return;
    }
    if (!g.brushing && Math.abs(at - g.x0) > 6) {
      g.brushing = true;
      hideTip();
      ref.current?.setPointerCapture(e.pointerId);
    }
    if (g.brushing) setBrush([g.x0, at]);
  };
  const up = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g.pts.delete(e.pointerId)) return;
    if (g.brushing) {
      const end = px(e);
      const l = Math.max(L, Math.min(g.x0, end)), r = Math.min(L + pw, Math.max(g.x0, end));
      if (r - l > 8) onView(msAt(l), msAt(r));
    }
    if (!g.pts.size) g.pinch = null;
    g.brushing = false;
    setBrush(null);
  };

  // the wheel: Ctrl (and a trackpad's pinch, which comes as Ctrl) zooms, sideways pans, plain scrolling scrolls the page
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  wheel.current = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      onZoom(Math.exp(Math.max(-1, Math.min(1, e.deltaY * 0.01))), msAt(px(e)));
    } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5) {
      e.preventDefault();
      const k = (e.deltaX / (pw || 1)) * (b - a);
      onView(a + k, b + k);
    }
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const f = (e: WheelEvent) => wheel.current(e);
    el.addEventListener('wheel', f, { passive: false });
    return () => el.removeEventListener('wheel', f);
  }, []);

  // ticks on whole days, weeks or months, about 90px apart
  const starts = ps.map((p) => p.start).filter((ms) => ms >= a && ms <= b);
  const every = Math.max(1, Math.ceil(starts.length / Math.max(2, Math.floor(pw / 90))));
  // the stretch before anything is known, shaded
  const knownX = known === null ? L + pw : Math.min(L + pw, Math.max(L, x(known)));
  const tick = (ms: number) => (unit === 'month' ? formatDate(ms, { month: 'short', year: '2-digit' }) : day(ms));
  const gap = (p: Period) => Math.min(4, (x(p.end) - x(p.start)) * 0.2);

  return (
    <div ref={ref} class="chart sr-zoom" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDblClick={onReset}>
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label={t('Channel performance over time')}>
          <defs><clipPath id={clip}><rect x={L} y={0} width={pw} height={H} /></clipPath></defs>
          {[hi, (hi + lo) / 2, lo].map((v) => (
            <>
              <line x1={L} x2={L + pw} y1={y(v)} y2={y(v)} class="grid" />
              <text x={L - 6} y={y(v) + 4} class="tick" text-anchor="end">{metric === 'hours' ? Math.round(v) : compact(Math.round(v))}</text>
            </>
          ))}
          <g clip-path={`url(#${clip})`}>
            {knownX > L && <rect x={L} y={T} width={knownX - L} height={ph} class="sr-before" />}
            {ps.map((p, i) => {
              const v = vals[i];
              const x0 = x(p.start) + gap(p) / 2, w = Math.max(1, x(p.end) - x(p.start) - gap(p));
              const parts = metric === 'hours' ? [...p.games].sort((m, n) => n[1] - m[1]) : [];
              const r = Math.min(4, w / 2);
              let base = 0;
              return (
                <g class="sr-col" style={{ '--k': Math.min(i, 60) }} {...tipProps(() => (
                  <Tip
                    title={label(p)}
                    rows={[
                      [t('Hours streamed'), p.ms ? hours(p.ms) : '—', metric === 'hours'],
                      [t('Streams'), num(p.streams), metric === 'streams'],
                      p.watched !== null && [t('Hours watched'), compact(p.watched), metric === 'watched'],
                      p.avg !== null && [t('Average viewers'), num(p.avg), metric === 'avg'],
                      p.peak !== null && [t('Peak viewers'), num(p.peak), metric === 'peak'],
                      p.views !== null && [t('VOD views'), compact(p.views), metric === 'views'],
                      p.gained !== null && [t('Followers gained'), signed(p.gained), metric === 'gained'],
                      p.rank !== null && [t('Rank'), `#${num(p.rank)}`, false],
                    ]}
                    games={[...p.games].sort((m, n) => n[1] - m[1]).slice(0, 5).map(([g, ms]) => [colorOf(g), named(g), hours(ms)])}
                  />
                ), `${label(p)}: ${v !== null ? fmt(v) : '—'}`)}>
                  <rect x={x(p.start)} y={T} width={Math.max(1, x(p.end) - x(p.start))} height={ph} fill="transparent" />
                  {metric === 'hours'
                    ? parts.map(([g, ms], j) => {
                        const h0 = base, h1 = base + ms / HOUR;
                        base = h1;
                        const yTop = y(h1), yBot = y(h0) - (j && w > 3 ? 1.5 : 0);
                        if (yBot - yTop < 0.75) return null;
                        const rr = j === parts.length - 1 ? Math.min(r, yBot - yTop) : 0;
                        return <path d={`M${x0},${yBot}V${yTop + rr}Q${x0},${yTop} ${x0 + rr},${yTop}H${x0 + w - rr}Q${x0 + w},${yTop} ${x0 + w},${yTop + rr}V${yBot}Z`} fill={colorOf(g)} />;
                      })
                    : v !== null && Math.abs(y(v) - y(0)) > 0.75 && (
                        <path d={barPath(x0, w, y(0), y(v))} class={v < 0 ? 'sr-vbar down' : 'sr-vbar'} style={v < 0 ? undefined : { fill: colorOf(topGames([p])[0] ?? '') }} />
                      )}
                </g>
              );
            })}
            {brush && <rect x={Math.max(L, Math.min(...brush))} y={T} width={Math.min(L + pw, Math.max(...brush)) - Math.max(L, Math.min(...brush))} height={ph} class="sr-brush" />}
          </g>
          {lo < 0 && <line x1={L} x2={L + pw} y1={y(0)} y2={y(0)} class="sr-zero" />}
          {empty && <text x={L + pw / 2} y={T + ph / 2} class="tick" text-anchor="middle">{t('Nothing known for this in this stretch')}</text>}
          {starts.map((ms, i) => {
            if (i % every) return null;
            const tx = unit === 'month' ? x(ms) : x(ms + DAY / 2);
            if (tx < L - 1 || tx > L + pw + 1) return null;
            return <text x={tx} y={H - 6} class="tick" text-anchor={tx < L + 24 ? 'start' : tx > L + pw - 24 ? 'end' : 'middle'}>{tick(ms)}</text>;
          })}
        </svg>
      )}
    </div>
  );
}

/** The whole range in miniature with the zoomed stretch picked out: drag it along, or tap to jump there. */
function MiniMap({ d, from, to, view, onView }: { d: Data; from: number; to: number; view: [number, number]; onView: (a: number, b: number) => void }) {
  const [ref, W] = useWidth();
  const ps = useMemo(() => overTime(d, from, to, unitFor(to - from)), [d, from, to]);
  const H = 34, L = 46, R = 6;
  const pw = Math.max(0, W - L - R);
  const x = (ms: number) => L + ((ms - from) / (to - from)) * pw;
  const msAt = (px: number) => from + ((px - L) / (pw || 1)) * (to - from);
  const max = Math.max(1, ...ps.map((p) => p.ms));
  const [a, b] = view;
  const grab = useRef<number | null>(null);
  const at = (e: PointerEvent) => msAt(e.clientX - (ref.current?.getBoundingClientRect().left ?? 0));
  const down = (e: PointerEvent) => {
    const ms = at(e);
    // inside the window it's held where it was taken; outside, the window jumps to centre there
    grab.current = ms >= a && ms <= b ? ms - a : (b - a) / 2;
    ref.current?.setPointerCapture(e.pointerId);
    if (!(ms >= a && ms <= b)) onView(ms - grab.current, ms - grab.current + (b - a));
  };
  const move = (e: PointerEvent) => {
    if (grab.current === null) return;
    const start = at(e) - grab.current;
    onView(start, start + (b - a));
  };
  const up = () => void (grab.current = null);
  return (
    <div ref={ref} class="sr-overview" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-hidden="true">
      {W > 0 && (
        <svg width={W} height={H}>
          {ps.map((p) => {
            const h = (p.ms / max) * (H - 6);
            return h > 0.5 && <rect x={x(Math.max(from, p.start)) + 0.5} y={H - 3 - h} width={Math.max(1, x(Math.min(to, p.end)) - x(Math.max(from, p.start)) - 1)} height={h} class="sr-ov-bar" />;
          })}
          <rect x={x(a)} y={1} width={Math.max(4, x(b) - x(a))} height={H - 2} rx={5} class="sr-ov-win" />
          <text x={L - 6} y={H / 2 + 4} class="tick" text-anchor="end">{t('All')}</text>
        </svg>
      )}
    </div>
  );
}

/** Followers as recorded here day by day, over the range; shown once there are a few days of them. */
function Followers({ d, from }: { d: Data; from: number }) {
  const pts = useMemo(() => d.followerDays.filter(([at]) => at >= from - DAY), [d, from]);
  return pts.length >= 3 ? <FollowerChart pts={pts} /> : null;
}

function FollowerChart({ pts }: { pts: [number, number][] }) {
  const [ref, W] = useWidth();
  const H = 120, L = 46, R = 8, T = 10, B = 20;
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  const pad = Math.max(1, (hi - lo) * 0.1);
  const pw = Math.max(0, W - L - R), ph = H - T - B;
  const x0 = pts[0][0], x1 = pts[pts.length - 1][0];
  const x = (ms: number) => L + ((ms - x0) / (x1 - x0 || 1)) * pw;
  const y = (v: number) => T + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * ph;
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const change = pts[pts.length - 1][1] - pts[0][1];
  return (
    <ChartCard
      wide
      title={t('Followers')}
      sub={t('{sign}{n} since {date}', { sign: change >= 0 ? '+' : '−', n: num(Math.abs(change)), date: day(x0) })}
      table={{ head: [t('Day'), t('Followers')], rows: pts.map((p) => [day(p[0]), num(p[1])]).reverse() }}
    >
      <div ref={ref} class="chart">
        {W > 0 && (
          <svg width={W} height={H} role="img" aria-label={t('Followers over time')}>
            {[hi, lo].map((v) => (
              <>
                <line x1={L} x2={L + pw} y1={y(v)} y2={y(v)} class="grid" />
                <text x={L - 6} y={y(v) + 4} class="tick" text-anchor="end">{compact(v)}</text>
              </>
            ))}
            <path d={line} class="tw-line" pathLength={1} />
            {pts.map((p) => (
              <g class="tw-col" {...tipProps(() => <Tip title={longDay(p[0])} rows={[[t('Followers'), num(p[1]), true]]} />, `${day(p[0])}: ${num(p[1])}`)}>
                <rect x={x(p[0]) - pw / pts.length / 2} y={T} width={pw / pts.length} height={ph} fill="transparent" />
                <line x1={x(p[0])} x2={x(p[0])} y1={T} y2={T + ph} class="tw-guide" />
              </g>
            ))}
            <text x={L} y={H - 4} class="tick" text-anchor="start">{day(x0)}</text>
            <text x={L + pw} y={H - 4} class="tick" text-anchor="end">{day(x1)}</text>
          </svg>
        )}
      </div>
    </ChartCard>
  );
}
