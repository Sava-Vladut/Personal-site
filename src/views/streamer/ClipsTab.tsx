// Streamer stats, Clips: the career as its most-watched clips tell it, the games they came from, and the clips.
import { useState } from 'preact/hooks';
import { formatDate } from '../../lib/dates';
import { gameName, type Career, type Streamer as Data } from '../../lib/streamer';
import { compact } from '../../lib/twitch';
import { ChartCard, LegendItem, tipProps, useWidth } from '../../components/charts';
import { Icon } from '../../components/icons';
import { count, t } from '../../lib/i18n';
import { Tip, num, type Ctx } from './shared';

export function ClipsTab({ d, colorOf, colors, c }: Ctx & { c: Career }) {
  if (!c.clips.length) return <p class="empty-note center wide">{t('No clips of this channel yet.')}</p>;
  return (
    <>
      <CareerChart d={d} c={c} colorOf={colorOf} colors={colors} />
      <Eras d={d} c={c} colorOf={colorOf} />
      <Moments d={d} c={c} />
    </>
  );
}

/** Each year since the channel was made, with the views of the biggest clips made that year, in the colours of their games. */
function CareerChart({ d, c, colorOf, colors }: { d: Data; c: Career; colorOf: (g: string) => string; colors: Map<string, string> }) {
  const [ref, W] = useWidth();
  const H = 200, L = 40, R = 4, T = 14, B = 22;
  const n = c.years.length;
  const pw = Math.max(0, W - L - R), ph = H - T - B;
  const max = Math.max(1, ...c.years.map((y) => y.views));
  const y = (v: number) => T + ph - (v / max) * ph;
  const band = pw / Math.max(1, n);
  const bw = Math.max(4, Math.min(28, band - 6));
  const named = (g: string) => gameName(d, g);
  const present = new Set(c.clips.map((x) => x.game));
  const legend = [...colors.keys()].filter((g) => present.has(g));
  const hasOther = [...present].some((g) => !colors.has(g));
  // Twitch added clips in 2016: the years before can't have any
  const before = c.years.findIndex((x) => x.year >= 2016);
  const every = band < 34 ? 2 : 1;
  const joined = d.createdAt ? c.years.findIndex((x) => x.year === new Date(d.createdAt!).getFullYear()) : -1;
  const top = c.clips[0];

  return (
    <ChartCard
      wide
      title={t('Most-clipped years')}
      sub={t('Views of their {n} most-watched clips, by the year each was made', { n: c.clips.length })}
      legend={<>{legend.map((g) => <LegendItem color={colorOf(g)} label={named(g)} />)}{hasOther && <LegendItem color={colorOf('')} label={t('Other games')} />}</>}
      table={{
        head: [t('Year'), t('Clip views'), t('Clips'), t('Biggest game')],
        rows: c.years.map((x) => [x.year, x.views ? num(x.views) : '—', x.clips || '—', x.clips ? named([...x.games].sort((p, q) => q[1] - p[1])[0][0]) : '—']).reverse(),
      }}
    >
      <div class="sr-career-facts">
        {c.best && <Fact label={t('Biggest year')} value={String(c.best.year)} sub={t('{n} of the top clips', { n: c.best.clips })} />}
        {top && <Fact label={t('Most-watched clip')} value={compact(top.views)} sub={`${named(top.game)} · ${new Date(top.at).getFullYear()}`} />}
        {c.eras[0] && <Fact label={t('Defining game')} value={c.eras[0].name} sub={t('{share} of the clip views', { share: `${Math.round((c.eras[0].views / (c.views || 1)) * 100)}%` })} />}
        <Fact label={t('Clipped years')} value={String(c.years.filter((x) => x.clips).length)} sub={t('of {n} on Twitch', { n: n - Math.max(0, joined) })} />
      </div>
      <div ref={ref} class="chart">
        {W > 0 && (
          <svg width={W} height={H} role="img" aria-label={t('Clip views each year')}>
            {before > 0 && (
              <>
                <rect x={L} y={T} width={before * band} height={ph} class="sr-before" />
                {before * band > 70 && <text x={L + (before * band) / 2} y={T + ph / 2} class="tick" text-anchor="middle">{t('before clips')}</text>}
              </>
            )}
            {[0, max / 2, max].map((v) => (
              <>
                <line x1={L} x2={L + pw} y1={y(v)} y2={y(v)} class="grid" />
                <text x={L - 6} y={y(v) + 4} class="tick" text-anchor="end">{compact(Math.round(v))}</text>
              </>
            ))}
            {c.years.map((yr, i) => {
              const x = L + i * band + (band - bw) / 2;
              const parts = [...yr.games].sort((p, q) => q[1] - p[1]);
              let base = 0;
              return (
                <g class="sr-col" style={{ '--k': i }} {...tipProps(() => (
                  <Tip
                    title={String(yr.year)}
                    rows={yr.clips ? [[t('Clip views'), num(yr.views), true], [t('Clips'), num(yr.clips)]] : [[yr.year < 2016 ? t('Before Twitch had clips') : t('None of the top clips'), '']]}
                    games={parts.slice(0, 4).map(([g, v]) => [colorOf(g), named(g), compact(v)])}
                  />
                ), `${yr.year}: ${num(yr.views)}`)}>
                  <rect x={L + i * band} y={T} width={band} height={ph} fill="transparent" />
                  {parts.map(([g, v], j) => {
                    const h0 = base, h1 = base + v;
                    base = h1;
                    const yTop = y(h1), yBot = y(h0) - (j ? 2 : 0);
                    if (yBot - yTop < 0.75) return null;
                    const r = j === parts.length - 1 ? Math.min(4, bw / 2, yBot - yTop) : 0;
                    return <path d={`M${x},${yBot}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + bw - r}Q${x + bw},${yTop} ${x + bw},${yTop + r}V${yBot}Z`} fill={colorOf(g)} />;
                  })}
                </g>
              );
            })}
            {joined >= 0 && <circle cx={L + joined * band + band / 2} cy={T + ph} r={4} class="sr-joined"><title>{t('Joined Twitch')}</title></circle>}
            {c.years.map((yr, i) => (i % every === 0 || i === n - 1) && (
              <text x={L + i * band + band / 2} y={H - 5} class={i === joined ? 'tick sr-tick-strong' : 'tick'} text-anchor="middle">{every > 1 ? `’${String(yr.year).slice(2)}` : yr.year}</text>
            ))}
          </svg>
        )}
      </div>
    </ChartCard>
  );
}

const Fact = ({ label, value, sub }: { label: string; value: string; sub: string }) => (
  <div class="sr-fact"><small>{label}</small><b>{value}</b><span>{sub}</span></div>
);

/** The games the biggest clips came from, each on a line across the career with a dot for every clip. */
function Eras({ d, c, colorOf }: { d: Data; c: Career; colorOf: (g: string) => string }) {
  const [all, setAll] = useState(false);
  const rows = all ? c.eras : c.eras.slice(0, 7);
  const span = Math.max(1, d.now - c.start);
  const maxViews = c.clips[0]?.views || 1;
  const pos = (ms: number) => `${(((ms - c.start) / span) * 100).toFixed(2)}%`;
  const year = (ms: number) => new Date(ms).getFullYear();
  const first = year(c.start), last = year(d.now);
  return (
    <section class="card tw-list sr-eras wide">
      <h3 class="chart-title">{t('Games in their top clips')}</h3>
      <p class="chart-sub">{t('Where their biggest clips came from, and when')}</p>
      <ul>
        {rows.map((e, i) => (
          <li style={{ '--k': i, '--c': colorOf(e.id) }}>
            {e.box ? <img class="sr-box" src={e.box} alt="" width={26} height={36} loading="lazy" /> : <span class="sr-box"><Icon name="device-gamepad-2" size={14} /></span>}
            <span class="sr-game">
              <b>{e.name}</b>
              <span class="sr-track" aria-hidden="true">
                <i class="sr-span" style={{ left: pos(e.first), width: `max(2px, calc(${pos(e.last)} - ${pos(e.first)}))` }} />
                {e.clips.map((x) => <i class="sr-pip" style={{ left: pos(x.at), '--s': (0.45 + 0.55 * Math.sqrt(x.views / maxViews)).toFixed(2) }} />)}
              </span>
              <small>
                {count(e.clips.length, 'clip', 'clips')} · {year(e.first) === year(e.last) ? year(e.first) : `${year(e.first)}–${year(e.last)}`}
              </small>
            </span>
            <span class="sr-game-h">{compact(e.views)}</span>
          </li>
        ))}
      </ul>
      <div class="sr-track-axis" aria-hidden="true"><span>{first}</span><span>{Math.round((first + last) / 2)}</span><span>{last}</span></div>
      {c.eras.length > 7 && (
        <button class="btn btn-quiet btn-s sr-more" onClick={() => setAll(!all)}>
          {all ? t('Show fewer') : t('Show all {n}', { n: c.eras.length })}
        </button>
      )}
    </section>
  );
}

/** The most-watched clips of all time. */
function Moments({ d, c }: { d: Data; c: Career }) {
  const [shown, setShown] = useState(5);
  const named = (g: string) => gameName(d, g);
  const len = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  return (
    <section class="card tw-list sr-moments wide">
      <h3 class="chart-title">{t('Biggest clips')}</h3>
      <p class="chart-sub">{t('Their most-watched clips of all time')}</p>
      <ol>
        {c.clips.slice(0, shown).map((x, i) => (
          <li style={{ '--k': Math.min(i, 12) }}>
            <a class="sr-clip" href={`https://www.twitch.tv/${d.login}/clip/${x.slug}`} target="_blank" rel="noopener">
              <span class="sr-thumb">
                {x.thumb && <img src={x.thumb} alt="" width={96} height={54} loading="lazy" />}
                <em>{i + 1}</em>
                {x.secs > 0 && <small>{len(x.secs)}</small>}
              </span>
              <span class="sr-clip-text">
                <b>{x.title || t('Untitled clip')}</b>
                <small>{named(x.game)} · {formatDate(x.at, { month: 'short', year: 'numeric' })}</small>
              </span>
              <span class="sr-clip-v"><Icon name="eye" size={14} /> {compact(x.views)}</span>
            </a>
          </li>
        ))}
      </ol>
      {c.clips.length > shown && (
        <button class="btn btn-quiet btn-s sr-more" onClick={() => setShown(shown + 10)}>{t('Show {n} more', { n: Math.min(10, c.clips.length - shown) })}</button>
      )}
    </section>
  );
}
