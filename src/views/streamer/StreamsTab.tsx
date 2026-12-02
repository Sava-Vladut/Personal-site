// Streamer stats, Streams: every day of the career on a calendar, when in the week they're live, and every stream.
import { useMemo, useState } from 'preact/hooks';
import { WEEKDAYS, formatDate, keyOf, monthShort, timeLabel } from '../../lib/dates';
import { clock, gameName, hours, overTime, unitStart, type Analysis, type Period } from '../../lib/streamer';
import { compact } from '../../lib/twitch';
import { ChartCard, hideTip, moveTip, showTip, tipProps, useWidth } from '../../components/charts';
import { Icon } from '../../components/icons';
import { Select } from '../../components/Select';
import { count, t } from '../../lib/i18n';
import { DAY, HOUR, RangePill, Tip, day, hm, longDay, num, signed, type Ctx } from './shared';

export function StreamsTab(x: Ctx) {
  const { d, a, r, onRange, loading } = x;
  return (
    <>
      <RangePill r={r} from={a.from} to={d.now} onRange={onRange} loading={loading} />
      {d.streams.length > 0 && <CalendarHeat {...x} />}
      {a.count > 0 ? (
        <>
          <When a={a} />
          <Streams {...x} />
        </>
      ) : (
        <p class="empty-note center wide">{t('No streams in {range}. Try a longer range.', { range: x.range })}</p>
      )}
    </>
  );
}

type CalMetric = 'avg' | 'hours' | 'peak' | 'gained';
const CAL_METRICS: { value: CalMetric; label: string }[] = [
  { value: 'avg', label: t('Average viewers') },
  { value: 'hours', label: t('Hours streamed') },
  { value: 'peak', label: t('Peak viewers') },
  { value: 'gained', label: t('Followers gained') },
];
const ALL = '*';
/** shades of a day, from a little to a lot */
const LEVELS = 5;

/**
 * Every day since the first stream, a year to a row of weeks, shaded by one measure; a game can be picked to see only
 * the days it was played. The whole history, whatever the range: it's the career at a glance.
 */
function CalendarHeat({ d }: Ctx) {
  const [metric, setMetric] = useState<CalMetric>('avg');
  const [game, setGame] = useState(ALL);
  const first = d.streams.at(-1)!.start;
  const ps = useMemo(() => overTime(d, first, d.now, 'day'), [d, first]);
  const byKey = useMemo(() => new Map(ps.map((p) => [keyOf(new Date(p.start)), p])), [ps]);
  // the games with how many days each was played, most first
  const games = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of ps) for (const [g, ms] of p.games) if (ms >= 60_000) n.set(g, (n.get(g) ?? 0) + 1);
    return [...n].sort((x, y) => y[1] - x[1]);
  }, [ps]);
  const played = (p: Period) => (game === ALL ? p.ms : p.games.get(game) ?? 0);
  const value = (p: Period): number | null => {
    if (played(p) < 60_000) return null;
    return metric === 'hours' ? played(p) / HOUR : metric === 'avg' ? p.avg : metric === 'peak' ? p.peak : p.gained;
  };
  // shades up to the 95th percentile, so one huge day doesn't leave the rest pale
  const top = useMemo(() => {
    const vs = ps.map(value).filter((v): v is number => v !== null && v > 0).sort((x, y) => x - y);
    return vs.length ? vs[Math.min(vs.length - 1, Math.floor(vs.length * 0.95))] : 1;
  }, [ps, metric, game]);
  const level = (v: number | null) => (v === null ? 0 : v <= 0 ? 1 : Math.max(1, Math.min(LEVELS, Math.ceil((v / top) * LEVELS))));
  const years: number[] = [];
  for (let y = new Date(d.now).getFullYear(); y >= new Date(first).getFullYear(); y--) years.push(y);
  const options = [{ value: ALL, label: t('All games ({n})', { n: games.length }) }, ...games.map(([g, n]) => ({ value: g, label: `${gameName(d, g)} · ${count(n, 'day', 'days')}` }))];
  const shownDays = ps.filter((p) => played(p) >= 60_000).length;

  return (
    <section class="card sr-block sr-cal wide">
      <header class="sr-head">
        <div>
          <h3 class="chart-title">{t('Streams by calendar day')}</h3>
          <p class="chart-sub">{t('{n} live since {date}', { n: count(shownDays, 'day', 'days'), date: day(first) })}</p>
        </div>
        <div class="sr-cal-picks">
          <Select class="sr-select" label={t('Game')} value={game} options={options} onChange={setGame}>
            <Icon name="filter" size={16} /><span>{game === ALL ? t('All games') : gameName(d, game)}</span><Icon name="chevron-down" size={16} />
          </Select>
          <Select class="sr-select" label={t('Measure')} value={metric} options={CAL_METRICS} onChange={setMetric} />
        </div>
      </header>
      <div class="sr-cal-years">
        {years.map((y) => <CalYear year={y} from={first} to={d.now} byKey={byKey} value={value} level={level} metric={metric} played={played} named={(g) => gameName(d, g)} />)}
      </div>
      <p class="sr-cal-key" aria-hidden="true">
        <span>{t('Less')}</span>
        {Array.from({ length: LEVELS }, (_, i) => <i class={`l${i + 1}`} />)}
        <span>{t('More')}</span>
        <i class="l0" /><span>{t('No stream')}</span>
        <i class="unk" /><span>{t('Not counted')}</span>
      </p>
    </section>
  );
}

/** One year of the calendar: weeks across, Monday to Sunday down; one tooltip handler for all of its days. */
function CalYear({ year, from, to, byKey, value, level, metric, played, named }: {
  year: number; from: number; to: number; byKey: Map<string, Period>; value: (p: Period) => number | null; level: (v: number | null) => number;
  metric: CalMetric; played: (p: Period) => number; named: (g: string) => string;
}) {
  const [ref, W] = useWidth();
  const jan1 = new Date(year, 0, 1).getTime();
  const mon = unitStart(jan1, 'week');
  // the year on a row of its own, the months under it, then the days: no label sits on another
  const L = 30, T = 36;
  const cols = 54;
  const cell = Math.max(5, Math.min(16, Math.floor((W - L) / cols)));
  const gap = cell >= 10 ? 2 : 1;
  const w = L + cols * cell, h = T + 7 * cell;
  // each day of the year: its place, and what it holds
  const days = useMemo(() => {
    const out: { at: number; col: number; row: number; p: Period | undefined }[] = [];
    for (const at = new Date(jan1); at.getFullYear() === year; at.setDate(at.getDate() + 1)) {
      const ms = at.getTime();
      if (ms + DAY <= unitStart(from, 'day') || ms > to) continue;
      const off = Math.round((ms - mon) / DAY);
      out.push({ at: ms, col: Math.floor(off / 7), row: (at.getDay() + 6) % 7, p: byKey.get(keyOf(at)) });
    }
    return out;
  }, [year, from, to, byKey]);
  const grid = useMemo(() => new Map(days.map((x) => [x.col * 7 + x.row, x])), [days]);
  const months = Array.from({ length: 12 }, (_, m) => {
    const at = new Date(year, m, 1).getTime();
    return { m, col: Math.floor(Math.round((at - mon) / DAY) / 7) };
  });

  const tip = (x: (typeof days)[number]) => {
    const p = x.p;
    if (!p || played(p) < 60_000) return <Tip title={longDay(x.at)} rows={[[t('No stream'), '']]} />;
    const v = value(p);
    return (
      <Tip
        title={formatDate(x.at, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        rows={[
          [t('Hours streamed'), hours(played(p)), metric === 'hours'],
          [t('Average viewers'), p.avg !== null ? num(p.avg) : '—', metric === 'avg'],
          [t('Peak viewers'), p.peak !== null ? num(p.peak) : '—', metric === 'peak'],
          p.gained !== null && [t('Followers gained'), signed(p.gained), metric === 'gained'],
          v === null && metric !== 'hours' && [t('Not counted that day'), ''],
        ]}
        games={[...p.games].sort((m, n) => n[1] - m[1]).slice(0, 4).map(([g, ms]) => ['var(--accent)', named(g), hours(ms)])}
      />
    );
  };
  const at = (e: PointerEvent) => {
    const box = (e.currentTarget as SVGElement).getBoundingClientRect();
    const col = Math.floor((e.clientX - box.left - L) / cell), row = Math.floor((e.clientY - box.top - T) / cell);
    return col >= 0 && row >= 0 && row < 7 ? grid.get(col * 7 + row) : undefined;
  };
  const over = (e: PointerEvent) => {
    const x = at(e);
    if (x) moveTip(e.clientX, e.clientY, () => tip(x));
    else if (e.pointerType === 'mouse') hideTip();
  };
  const down = (e: PointerEvent) => {
    const x = at(e);
    if (x) showTip(e.clientX, e.clientY, tip(x));
  };

  return (
    <div ref={ref} class="sr-cal-year">
      {W > 0 && (
        <svg width={w} height={h} role="img" aria-label={t('Streams in {year}', { year: String(year) })}
          onPointerMove={over} onPointerDown={down} onPointerLeave={(e: PointerEvent) => e.pointerType === 'mouse' && hideTip()}>
          <text x={0} y={15} class="sr-cal-y">{year}</text>
          {months.map(({ m, col }) => col >= 0 && col < cols - 2 && <text x={L + Math.max(0, col) * cell} y={T - 6} class="tick">{monthShort(year, m)}</text>)}
          {[0, 2, 4].map((row) => <text x={0} y={T + row * cell + cell - 2} class="tick sr-cal-wd">{WEEKDAYS[row]}</text>)}
          {days.map((x) => {
            const v = x.p ? value(x.p) : null;
            const live = !!x.p && played(x.p) >= 60_000;
            const cls = !live ? 'l0' : v === null ? 'unk' : `l${level(v)}`;
            return <rect x={L + x.col * cell} y={T + x.row * cell} width={cell - gap} height={cell - gap} rx={Math.min(3, cell / 4)} class={cls} />;
          })}
        </svg>
      )}
    </div>
  );
}

/** How often they're live at each hour of each weekday, in the viewer's time. */
function When({ a }: { a: Analysis }) {
  const hoursRow = Array.from({ length: 24 }, (_, h) => h);
  const best = a.byWeekday.reduce((m, v, i) => (v > a.byWeekday[m] ? i : m), 0);
  return (
    <ChartCard
      title={t('When they’re live')}
      sub={t('In your time: the darker, the more often they’re live then')}
      table={{
        head: [t('Day'), t('Hours live on average'), t('Most often live')],
        rows: WEEKDAYS.map((w, i) => {
          const peak = a.often[i].reduce((m, v, h) => (v > a.often[i][m] ? h : m), 0);
          return [w, hours(a.byWeekday[i] * HOUR), a.often[i][peak] ? `${clock(peak * 60)} (${Math.round(a.often[i][peak] * 100)}%)` : '—'];
        }),
      }}
    >
      <div class="sr-heat" role="img" aria-label={t('How often they’re live at each hour')}>
        <span />
        {hoursRow.map((h) => <span class="tick-html">{h % 6 === 0 ? clock(h * 60).replace(/:00$/, '') : ''}</span>)}
        {WEEKDAYS.map((w, d) => (
          <>
            <span class="tick-html">{w}</span>
            {hoursRow.map((h) => {
              const v = a.often[d][h];
              return (
                <i
                  style={{ '--v': v.toFixed(3) }}
                  class={v ? '' : 'off'}
                  {...tipProps(() => (
                    <Tip title={`${w} ${clock(h * 60)}–${clock(((h + 1) % 24) * 60)}`} rows={[[t('Live then'), `${Math.round(v * 100)}%`, true]]} />
                  ), `${w} ${clock(h * 60)}: ${Math.round(v * 100)}%`)}
                />
              );
            })}
          </>
        ))}
      </div>
      <div class="sr-week">
        {WEEKDAYS.map((w, i) => (
          <span class={i === best && a.byWeekday[i] ? 'best' : ''} style={{ '--h': Math.min(1, a.byWeekday[i] / Math.max(1, ...a.byWeekday)).toFixed(3) }}>
            <i />
            <b>{a.byWeekday[i] >= 0.05 ? a.byWeekday[i].toFixed(1) : '0'}</b>
            <small>{w}</small>
          </span>
        ))}
      </div>
      <p class="chart-sub sr-week-note">{t('Hours live on an average day of the week')}</p>
    </ChartCard>
  );
}

/** Every stream in the range, newest first, each with its games as a strip; tap one for the whole of it. */
function Streams({ d, a, colorOf, onOpen }: Ctx) {
  const [shown, setShown] = useState(15);
  return (
    <section class="card tw-list sr-streams">
      <h3 class="chart-title">{t('Every stream')}</h3>
      <p class="chart-sub">{t('{n} in {range} · tap one to see its games hour by hour', { n: count(a.streams.length, 'stream', 'streams'), range: a.span <= 31 ? t('the last {n} days', { n: a.span }) : t('since {date}', { date: day(a.from) }) })}</p>
      <ul>
        {a.streams.slice(0, shown).map((s, i) => {
          const len = Math.max(1, s.end - s.start);
          const games = [...new Set(s.segs.map((x) => x[0]))];
          return (
            <li style={{ '--k': Math.min(i, 12) }}>
              <button class="sr-stream" onClick={() => onOpen(s)}>
                <span class="sr-stream-top">
                  <b>{s.live && <span class="tw-live" aria-label={t('live')} />}{day(s.start)}</b>
                  <span>{timeLabel(s.start)}–{s.live ? t('now') : timeLabel(s.end)}</span>
                  <span class="sr-stream-len">{hm(len)}</span>
                </span>
                <span class="sr-strip" aria-hidden="true">
                  {s.segs.map(([g, , ms]) => <i style={{ flexGrow: ms / len, background: colorOf(g) }} />)}
                </span>
                <span class="sr-stream-games">
                  {games.slice(0, 3).map((g) => gameName(d, g)).join(' · ')}
                  {games.length > 3 && ` · ${t('+{n} more', { n: games.length - 3 })}`}
                </span>
                {s.avg !== undefined ? <span class="sr-stream-v" title={t('average viewers')}><Icon name="eye" size={14} /> {num(s.avg)}</span>
                  : s.views !== undefined && <span class="sr-stream-v" title={t('VOD views')}><Icon name="player-play" size={14} /> {compact(s.views)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {a.streams.length > shown && (
        <button class="btn btn-quiet btn-s sr-more" onClick={() => setShown(shown + 30)}>{t('Show {n} more', { n: Math.min(30, a.streams.length - shown) })}</button>
      )}
    </section>
  );
}
