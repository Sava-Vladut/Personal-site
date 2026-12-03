// Streamer stats, Games: how the range's time was shared among games, then every game in a table to sort.
import { useMemo, useState } from 'preact/hooks';
import { boxArt, hours, type GameRow } from '../../lib/streamer';
import { tipProps } from '../../components/charts';
import { Icon } from '../../components/icons';
import { LOCALE, count, t } from '../../lib/i18n';
import { C, HOUR, RangePill, Tip, fixed, fullDay, num, signed, type Ctx } from './shared';

export function GamesTab(x: Ctx) {
  const { d, a, r, onRange, loading } = x;
  return (
    <>
      <RangePill r={r} from={a.from} to={d.now} onRange={onRange} loading={loading} />
      {a.games.length ? (
        <>
          <Distribution {...x} />
          <GameTable {...x} />
        </>
      ) : (
        <p class="empty-note center wide">{t('No streams in {range}. Try a longer range.', { range: x.range })}</p>
      )}
    </>
  );
}

const share = (ms: number, total: number) => `${(Math.round((ms / (total || 1)) * 1000) / 10).toLocaleString(LOCALE)}%`;

/** The range's hours as one strip: each big game as wide as its share, in its cover; the rest together in grey. */
function Distribution({ a, colorOf, range }: Ctx) {
  const total = a.total || 1;
  const top = a.games.filter((g) => g.ms / total >= 0.025).slice(0, 8);
  const rest = a.games.filter((g) => !top.includes(g));
  const restMs = rest.reduce((x, g) => x + g.ms, 0);
  // where each segment starts along the strip (0 … 1), so its label shows as the reveal reaches it
  const whole = top.reduce((x, g) => x + g.ms, restMs) || 1;
  let before = 0;
  const at = (ms: number) => ((before += ms) - ms) / whole;
  return (
    <section class="card sr-block sr-dist wide">
      <header class="sr-head">
        <div>
          <h3 class="chart-title">{t('Stream time distribution')}</h3>
          <p class="chart-sub">{t('{n} in {range}', { n: count(a.games.length, 'game', 'games'), range })} · {hours(a.total)}</p>
        </div>
      </header>
      <div class="sr-dist-strip">
        {top.map((g) => (
          <span key={g.id} class="sr-dist-seg" style={{ flexGrow: g.ms, '--c': colorOf(g.id), '--at': at(g.ms) }} {...tipProps(() => (
            <Tip title={g.name} rows={[[t('Hours streamed'), hours(g.ms), true], [t('Share of the time'), share(g.ms, total)], [t('Streams'), num(g.streams)]]} />
          ), `${g.name}: ${share(g.ms, total)}`)}>
            <em><span>{share(g.ms, total)}</span></em>
            <span class="sr-dist-art" style={g.box ? { backgroundImage: `url("${boxArt(g.box, 90, 120)}")` } : undefined} />
          </span>
        ))}
        {restMs > 0 && (
          <span key="other" class="sr-dist-seg other" style={{ flexGrow: restMs, '--at': at(restMs) }} {...tipProps(() => (
            <Tip title={t('Other games')} rows={[[t('Hours streamed'), hours(restMs), true], [t('Share of the time'), share(restMs, total)], [t('Games'), num(rest.length)]]} />
          ), `${t('Other games')}: ${share(restMs, total)}`)}>
            <em><span>{share(restMs, total)}</span></em>
            <span class="sr-dist-art"><Icon name="device-gamepad-2" size={22} /></span>
          </span>
        )}
      </div>
    </section>
  );
}

type Sort = 'ms' | 'avg' | 'peak' | 'fol' | 'last';
const avgOf = (g: GameRow) => (g.recMs ? g.watched / g.recMs : null);
const folOf = (g: GameRow) => (g.folMs >= HOUR / 2 ? g.fol / (g.folMs / HOUR) : null);
const KEYS: Record<Sort, (g: GameRow) => number | null> = { ms: (g) => g.ms, avg: avgOf, peak: (g) => g.peak, fol: folOf, last: (g) => g.last };

/** Every game of the range, with its hours, viewers, most viewers, followers an hour and when it was last played. */
function GameTable({ a, colorOf }: Ctx) {
  const [by, setBy] = useState<Sort>('ms');
  const [all, setAll] = useState(false);
  const sorted = useMemo(() => a.games.slice().sort((p, q) => (KEYS[by](q) ?? -Infinity) - (KEYS[by](p) ?? -Infinity) || q.ms - p.ms), [a, by]);
  const rows = all ? sorted : sorted.slice(0, 25);
  const max = (k: Sort) => Math.max(1e-9, ...a.games.map((g) => Math.abs(KEYS[k](g) ?? 0)));
  const maxes = { ms: max('ms'), avg: max('avg'), peak: max('peak'), fol: max('fol') };
  const cols: [Sort, string][] = [['ms', t('Stream time')], ['avg', t('Avg viewers')], ['peak', t('Max viewers')], ['fol', t('Followers / hour')], ['last', t('Last seen')]];
  const bar = (v: number | null, k: 'ms' | 'avg' | 'peak' | 'fol') => ({ '--w': `${v === null ? 0 : Math.min(100, (Math.abs(v) / maxes[k]) * 100).toFixed(1)}%` });
  const fol1 = (v: number) => fixed(v).replace(/^\+/, '');
  return (
    <section class="card sr-block sr-gt wide">
      <header class="sr-head">
        <div>
          <h3 class="chart-title">{t('Every game they streamed')}</h3>
          <p class="chart-sub">{t('Tap a column to sort by it')}</p>
        </div>
      </header>
      {/* on a phone the columns don't fit: the sort is a row of chips instead */}
      <div class="chips scroll-x sr-gt-sort" role="toolbar" aria-label={t('Sort by')}>
        {cols.map(([k, name]) => <button class="chip" aria-pressed={by === k} onClick={() => setBy(k)}>{name}</button>)}
      </div>
      <div class="sr-gt-table" role="table" aria-label={t('Games')}>
        <div class="sr-gt-row sr-gt-headrow" role="row">
          <span role="columnheader">#</span>
          <span role="columnheader">{t('Game')}</span>
          {cols.map(([k, name]) => (
            <span role="columnheader" aria-sort={by === k ? 'descending' : 'none'}>
              <button class={by === k ? 'on' : ''} onClick={() => setBy(k)}>{name}{by === k && <Icon name="chevron-down" size={14} />}</button>
            </span>
          ))}
        </div>
        {rows.map((g, i) => {
          const avg = avgOf(g), fol = folOf(g);
          return (
            <div class="sr-gt-row" role="row" style={{ '--k': Math.min(i, 20), '--c': colorOf(g.id) }}>
              <span class="sr-gt-n" role="cell">{i + 1}</span>
              <span class="sr-gt-game" role="cell">
                {g.box ? <img class="sr-box" src={boxArt(g.box, 60, 80)!} alt="" width={30} height={40} loading="lazy" /> : <span class="sr-box"><Icon name="device-gamepad-2" size={14} /></span>}
                <b>{g.name}</b>
              </span>
              <span class="sr-gt-c" role="cell" style={{ ...bar(g.ms, 'ms'), '--bc': C.hours }}>
                <span><b>{num(Math.round(g.ms / HOUR))}</b><small>{share(g.ms, a.total)}</small></span><i />
              </span>
              <span class="sr-gt-c" role="cell" style={{ ...bar(avg, 'avg'), '--bc': C.viewers }}><span><b>{avg !== null ? num(Math.round(avg)) : '—'}</b></span><i /></span>
              <span class="sr-gt-c" role="cell" style={{ ...bar(g.peak, 'peak'), '--bc': C.peak }}><span><b>{g.peak !== null ? num(g.peak) : '—'}</b></span><i /></span>
              <span class="sr-gt-c" role="cell" style={{ ...bar(fol, 'fol'), '--bc': C.followers }}><span><b>{fol !== null ? fol1(fol) : '—'}</b></span><i /></span>
              <span class="sr-gt-last" role="cell">{fullDay(g.last)}</span>
              <small class="sr-gt-mobile">
                {[
                  t('{n} watching', { n: avg !== null ? num(Math.round(avg)) : '—' }),
                  g.peak !== null ? t('{n} at most', { n: num(g.peak) }) : null,
                  fol !== null ? t('{n} followers an hour', { n: fol1(fol) }) : g.folMs ? t('{n} followers', { n: signed(Math.round(g.fol)) }) : null,
                  t('last {date}', { date: fullDay(g.last) }),
                ].filter(Boolean).join(' · ')}
              </small>
            </div>
          );
        })}
      </div>
      {a.games.length > 25 && (
        <button class="btn btn-quiet btn-s sr-more" onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {n}', { n: a.games.length })}</button>
      )}
    </section>
  );
}
