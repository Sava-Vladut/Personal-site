// Streamer stats, Overview: the range at a glance, the whole career in four numbers, the stream on now, the career
// month by month, the latest streams, who it is with the games they play most, how a stream usually goes, and clips.
import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { formatDate } from '../../lib/dates';
import { boxArt, clock, hours, knownFrom, lifetime, overTime, sums, unitFor, type Period } from '../../lib/streamer';
import { compact } from '../../lib/twitch';
import { ChartCard, CountUp, LegendItem, tipProps, useWidth } from '../../components/charts';
import { Icon } from '../../components/icons';
import { LOCALE, t } from '../../lib/i18n';
import { C, DAY, Delta, HOUR, Key, RangeLinks, SectionHead, Tip, change, day, fixed, fullDay, hm, kilo, longDay, num, signed, type Ctx } from './shared';

export function OverviewTab(x: Ctx) {
  const { d, a } = x;
  return (
    <>
      {!d.streams.length ? (
        <section class="card sr-note wide">
          <p>{d.vodsMissing ? t('Twitch didn’t list this channel’s past streams just now. Try again in a minute.') : t('No past streams to read: this channel keeps no VODs.')}</p>
          {d.recordingSince && <p>{t('Streams are recorded here from now on, every 5 minutes while it’s live.')}</p>}
        </section>
      ) : (
        <Performance {...x} />
      )}
      <Lifetime {...x} />
      {d.live && <LivePanel {...x} />}
      {d.streams.length > 1 && <CareerCombo {...x} />}
      {d.streams.length > 0 && <RecentStreams {...x} />}
      <div class="sr-row sr-row-profile wide">
        <Profile {...x} />
        {x.all.games.length > 0 && <TopGames {...x} />}
      </div>
      {a.count > 0 && (
        <div class="sr-row wide">
          <AverageStream {...x} />
          <Various {...x} />
        </div>
      )}
      {(d.clips?.length ?? 0) > 0 && <PopularClips {...x} />}
    </>
  );
}

/** A figure as TwitchTracker sets it: the number big and on the right, its arrow against the range before, its name in its colour. */
function Tile({ label, value, delta, vs, color, sub, k }: { label: string; value: ComponentChildren; delta?: number | null; vs?: string; color: string; sub?: ComponentChildren; k: number }) {
  return (
    <div class="sr-tile" style={{ '--c': color, '--k': k }}>
      <b>{value}{delta !== undefined && <Delta v={delta} vs={vs} />}</b>
      <small>{label}</small>
      {sub && <span>{sub}</span>}
    </div>
  );
}

/** The range at a glance: eight figures, each set against the range before it. */
function Performance({ d, a, r, range, onRange }: Ctx) {
  const days = r[5];
  const s = d.summary;
  const cur = useMemo(() => sums(d, a.from, d.now), [d, a.from]);
  const prev = useMemo(() => (days ? sums(d, a.from - days * DAY, a.from) : null), [d, a.from, days]);
  // TwitchTracker's month covers 30 days better than streams with no viewers counted
  const month = !cur.recorded && days === 30 && s ? s : null;
  const avg = month && month.avg !== null ? month.avg : cur.avg;
  const peak = month && month.peak !== null ? month.peak : cur.peak;
  const gained = month && month.followers !== null ? month.followers : cur.gained;
  const watched = month && month.hoursWatched !== null ? month.hoursWatched : cur.watched;
  const hoursLive = a.total / HOUR;
  const perHour = gained !== null && hoursLive >= 1 ? gained / hoursLive : null;
  const prevPerHour = prev && prev.gained !== null && prev.ms >= HOUR ? prev.gained / (prev.ms / HOUR) : null;
  const both = cur.recorded && !!prev?.recorded;
  const whole = !!prev?.whole;
  const vs = r[4];
  const foot = (has: boolean, mine: boolean) => (cur.recorded || (month && has) ? undefined : mine ? t('recorded streams only') : t('not recorded yet'));
  const d1 = (n: number) => n.toLocaleString(LOCALE, { maximumFractionDigits: Math.abs(n) < 100 ? 1 : 0 });
  return (
    <section class="card sr-block wide">
      <SectionHead title={t('Performance summary')} sub={t('Streamed in {range}', { range })}>
        <RangeLinks r={r} onRange={onRange} />
      </SectionHead>
      {!a.count ? (
        <p class="sr-small">{t('No streams in {range}. Try a longer range.', { range })}</p>
      ) : (
        <div class="sr-tiles">
          <Tile k={0} color={C.hours} label={t('Hours streamed')} value={d1(hoursLive)} delta={days ? change(a.total, prev?.ms, whole) : undefined} vs={vs} />
          <Tile k={1} color={C.viewers} label={t('Average viewers')} value={avg !== null ? <CountUp value={avg} /> : '—'} delta={days ? change(cur.avg, prev?.avg, both) : undefined} vs={vs}
            sub={foot(s?.avg != null, cur.avg !== null)} />
          <Tile k={2} color={C.peak} label={t('Peak viewers')} value={peak !== null ? <CountUp value={peak} /> : '—'} delta={days ? change(cur.peak, prev?.peak, both) : undefined} vs={vs}
            sub={foot(s?.peak != null, cur.peak !== null)} />
          <Tile k={3} color={C.watched} label={t('Hours watched')} value={watched !== null ? <CountUp value={watched} /> : '—'} delta={days ? change(cur.watched, prev?.watched, both) : undefined} vs={vs}
            sub={foot(s?.hoursWatched != null, cur.watched !== null)} />
          <Tile k={4} color={C.followers} label={t('Followers gained')} value={gained !== null ? signed(gained) : '—'}
            delta={days && prev?.gained && prev.gained > 0 ? change(cur.gained, prev.gained) : undefined} vs={vs} sub={foot(s?.followers != null, gained !== null)} />
          <Tile k={5} color={C.followers} label={t('Followers per hour')} value={perHour !== null ? fixed(perHour, 2) : '—'}
            delta={days && prevPerHour && prevPerHour > 0 && perHour !== null ? change(perHour, prevPerHour) : undefined} vs={vs} />
          <Tile k={6} color={C.games} label={t('Games streamed')} value={<CountUp value={a.games.length} />} delta={days ? change(cur.games, prev?.games, whole) : undefined} vs={vs} />
          <Tile k={7} color={C.days} label={t('Active days')} value={<>{num(a.daysLive)}<small class="sr-of"> / {num(a.span)}</small></>}
            delta={days ? change(cur.days, prev?.days, whole) : undefined} vs={vs} />
        </div>
      )}
    </section>
  );
}

/** The whole career in four numbers. */
function Lifetime({ d, loading }: Ctx) {
  const l = useMemo(() => lifetime(d), [d]);
  return (
    <section class="card sr-block wide">
      <SectionHead title={t('Lifetime overview')} sub={l.first ? t('Everything known, since {date}', { date: fullDay(l.first) }) : undefined}>
        {loading && <span class="sr-loading">{t('Loading the history…')}</span>}
      </SectionHead>
      <div class="sr-tiles">
        <Tile k={0} color={C.hours} label={t('Total hours streamed')} value={<CountUp value={Math.round(l.ms / HOUR)} />} />
        <Tile k={1} color={C.peak} label={t('Highest number of viewers')} value={l.peak ? <CountUp value={l.peak.n} /> : '—'} sub={l.peak ? fullDay(l.peak.at) : undefined} />
        <Tile k={2} color={C.followers} label={t('Total followers')} value={d.followers !== null ? <CountUp value={d.followers} /> : '—'} />
        <Tile k={3} color={C.games} label={t('Total games streamed')} value={<CountUp value={l.games} />} />
      </div>
    </section>
  );
}

/** The stream on now: a still of it, its game, how many watch against their usual, and for how long. */
function LivePanel({ d }: Ctx) {
  const live = d.live!;
  const usual = d.summary?.avg ?? null;
  // a new still each minute (Twitch's preview is kept fresh behind the same address)
  const still = `https://static-cdn.jtvnw.net/previews-ttv/live_user_${d.login}-440x248.jpg?t=${Math.floor(d.now / 60_000)}`;
  const href = `https://www.twitch.tv/${d.login}`;
  return (
    <section class="card sr-livecard wide">
      <a class="sr-live-still" href={href} target="_blank" rel="noopener" aria-label={t('Watch on Twitch')}>
        <img src={still} alt="" width={440} height={248} loading="lazy" />
        <span class="sr-live-play" aria-hidden="true"><Icon name="player-play" size={24} /></span>
      </a>
      {live.box ? <img class="sr-live-box" src={boxArt(live.box, 144, 192)!} alt="" width={144} height={192} loading="lazy" /> : <span class="sr-live-box" aria-hidden="true"><Icon name="device-gamepad-2" size={28} /></span>}
      <div class="sr-live-facts">
        <span class="sr-live-tag"><span class="tw-live" aria-hidden="true" />{t('Live stream')}</span>
        <p><b>{num(live.viewers)}</b><small>{t('viewers watching')}</small></p>
        {usual ? <p><b>{Math.round((live.viewers / usual) * 100)}%</b><small>{t('of their usual {n}', { n: num(usual) })}</small></p> : null}
        <p><b>{hm(d.now - live.since)}</b><small>{t('stream duration')}</small></p>
      </div>
      <p class="sr-live-what">
        <b>{live.game ?? t('No category')}</b>
        {live.title && <span>{live.title}</span>}
      </p>
    </section>
  );
}

/** The whole career a month at a time (or a week, a day, when there's little of it): hours as bars, viewers as a line. */
function CareerCombo({ d, onTab }: Ctx) {
  const from = knownFrom(d) ?? d.now - 30 * DAY;
  const unit = unitFor(d.now - from);
  const ps = useMemo(() => overTime(d, from, d.now, unit), [d, from, unit]);
  const [ref, W] = useWidth();
  const H = 220, L = 44, R = 40, T = 12, B = 22;
  const pw = Math.max(0, W - L - R), ph = H - T - B;
  const n = ps.length;
  const band = pw / Math.max(1, n);
  const maxH = Math.max(1, ...ps.map((p) => p.ms / HOUR));
  const maxV = Math.max(1, ...ps.map((p) => p.avg ?? 0));
  const yH = (h: number) => T + ph - (h / maxH) * ph;
  const yV = (v: number) => T + ph - (v / maxV) * ph * 0.94;
  const bw = Math.max(1, Math.min(14, band * 0.62));
  const cx = (i: number) => L + i * band + band / 2;
  // the line breaks where nobody was counted
  let line = '', pen = false;
  ps.forEach((p, i) => {
    if (p.avg === null) return void (pen = false);
    line += `${pen ? 'L' : 'M'}${cx(i).toFixed(1)},${yV(p.avg).toFixed(1)}`;
    pen = true;
  });
  const label = (p: Period) =>
    unit === 'month' ? formatDate(p.start, { month: 'long', year: 'numeric' }) : unit === 'week' ? t('Week of {date}', { date: day(p.start) }) : longDay(p.start);
  // the axis: each January's year on a monthly chart, otherwise dates about 90px apart
  const ticks: [number, string][] = [];
  if (unit === 'month') {
    const years = ps.map((p, i) => [i, new Date(p.start)] as const).filter(([i, at]) => at.getMonth() === 0 || i === 0);
    const every = Math.max(1, Math.ceil(years.length / Math.max(2, Math.floor(pw / 46))));
    years.forEach(([i, at], k) => k % every === 0 && ticks.push([i, String(at.getFullYear())]));
  } else {
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 90))));
    ps.forEach((p, i) => i % every === 0 && ticks.push([i, day(p.start)]));
  }
  const head = unit === 'month' ? t('Month') : unit === 'week' ? t('Week') : t('Day');
  return (
    <ChartCard
      wide
      title={t('Channel performance over time')}
      sub={t('Everything known, since {date}', { date: fullDay(from) })}
      legend={<><LegendItem color={C.viewers} label={t('Average viewers')} line /><LegendItem color={`color-mix(in oklab, ${C.hours} 45%, transparent)`} label={t('Hours streamed')} /></>}
      table={{
        head: [head, t('Average viewers'), t('Peak viewers'), t('Hours streamed'), t('Followers gained')],
        rows: ps.map((p) => [label(p), p.avg !== null ? num(p.avg) : '—', p.peak !== null ? num(p.peak) : '—', p.ms ? hours(p.ms) : '—', p.gained !== null ? signed(p.gained) : '—']).reverse(),
      }}
    >
      <div ref={ref} class="chart sr-combo">
        {W > 0 && (
          <svg width={W} height={H} role="img" aria-label={t('Channel performance over time')}>
            {[maxV, maxV / 2, 0].map((v) => (
              <>
                <line x1={L} x2={L + pw} y1={yV(v)} y2={yV(v)} class="grid" />
                <text x={L - 6} y={yV(v) + 4} class="tick" text-anchor="end">{compact(Math.round(v))}</text>
              </>
            ))}
            {[maxH, maxH / 2].map((h) => <text x={L + pw + 6} y={yH(h) + 4} class="tick" text-anchor="start">{t('{n} h', { n: Math.round(h) })}</text>)}
            {ps.map((p, i) => {
              const h = p.ms / HOUR;
              return (
                <g class="sr-col" style={{ '--k': Math.min(i, 60) }} {...tipProps(() => (
                  <Tip title={label(p)} rows={[
                    [t('Average viewers'), p.avg !== null ? num(p.avg) : '—', true],
                    p.peak !== null && [t('Peak viewers'), num(p.peak)],
                    [t('Hours streamed'), p.ms ? hours(p.ms) : '—'],
                    p.gained !== null && [t('Followers gained'), signed(p.gained)],
                  ]} />
                ), `${label(p)}: ${p.avg !== null ? num(p.avg) : '—'}`)}>
                  <rect x={L + i * band} y={T} width={band} height={ph} fill="transparent" />
                  {h > 0 && yH(0) - yH(h) > 0.75 && <path d={`M${cx(i) - bw / 2},${T + ph}V${yH(h)}H${cx(i) + bw / 2}V${T + ph}Z`} class="sr-combo-bar" />}
                </g>
              );
            })}
            <path d={line} class="sr-combo-line" style={{ stroke: C.viewers }} />
            {ticks.map(([i, text]) => <text x={cx(i)} y={H - 6} class="tick" text-anchor={i === 0 ? 'start' : 'middle'}>{text}</text>)}
          </svg>
        )}
      </div>
      <button class="btn btn-quiet btn-s sr-more" onClick={() => onTab('stats')}>{t('More in {tab}', { tab: t('Statistics') })} <Icon name="chevron-right" size={16} /></button>
    </ChartCard>
  );
}

/** The latest streams, three to a row on a wide screen: when, the most watching, followers gained and how long. */
function RecentStreams({ d, onOpen, onTab }: Ctx) {
  const list = d.streams.slice(0, 15);
  const peakOf = (s: (typeof list)[number]) => s.peak ?? s.avg ?? null;
  const maxPeak = Math.max(1, ...list.map((s) => peakOf(s) ?? 0));
  const maxFol = Math.max(1, ...list.map((s) => Math.abs(s.fol ?? 0)));
  const maxLen = Math.max(1, ...list.map((s) => s.end - s.start));
  const w = (v: number, max: number) => `${Math.min(100, (Math.abs(v) / max) * 100).toFixed(1)}%`;
  return (
    <section class="card sr-block sr-recent wide">
      <SectionHead title={t('Recent streams')} to="streams" onTab={onTab} />
      <Key items={[[C.viewers, t('Most viewers')], [C.followers, t('Followers')], ['var(--ink-2)', t('Time streamed')]]} />
      <ul class="sr-recent-grid">
        {list.map((s, i) => {
          const at = new Date(s.start);
          const peak = peakOf(s);
          return (
            <li style={{ '--k': i }}>
              <button class={s.live ? 'sr-rs live' : 'sr-rs'} onClick={() => onOpen(s)} aria-label={`${longDay(s.start)}, ${hm(s.end - s.start)}`}>
                <span class="sr-rs-date">
                  <b>{String(at.getDate()).padStart(2, '0')}</b>
                  <span><small>{formatDate(s.start, { month: 'short' })}</small><small>{at.getFullYear()}</small></span>
                </span>
                <span class="sr-rs-n v" style={{ '--w': w(peak ?? 0, maxPeak) }}><b>{peak !== null ? kilo(peak) : '—'}</b><i /></span>
                <span class={`sr-rs-n f${(s.fol ?? 0) < 0 ? ' neg' : ''}`} style={{ '--w': w(s.fol ?? 0, maxFol) }}><b>{s.fol !== undefined ? kilo(s.fol) : '—'}</b><i /></span>
                <span class="sr-rs-n t" style={{ '--w': w(s.end - s.start, maxLen) }}><b>{hm(s.end - s.start)}</b><i /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const languageName = (code: string | null) => {
  if (!code) return null;
  try {
    return new Intl.DisplayNames([LOCALE], { type: 'language' }).of(code) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
};

/** Who it is: the card TwitchTracker keeps on the left. */
function Profile({ d, all }: Ctx) {
  const rank = d.summary?.rank ?? null;
  const avg = d.summary?.avg ?? all.viewers?.avg ?? null;
  const last = d.streams.find((s) => !s.live);
  const role = d.partner ? t('Partner') : d.affiliate ? t('Affiliate') : null;
  return (
    <section class="card sr-profile">
      <h4 class="sr-cap">{t('Streamer profile')}</h4>
      <div class="sr-profile-who">
        {d.avatar ? <img class="sr-avatar" src={d.avatar} alt="" width={84} height={84} loading="lazy" /> : <span class="sr-avatar" />}
        <b class="sr-profile-name">{d.name}</b>
        {rank !== null && <small>{t('Ranked #{n} on Twitch', { n: num(rank) })}</small>}
        {d.live ? <span class="sr-badge live">{t('Streaming now')}</span> : last ? <span class="sr-badge">{t('Last live {date}', { date: day(last.end) })}</span> : null}
      </div>
      <dl class="sr-profile-nums">
        <div><dt>{t('Followers')}</dt><dd><i style={{ background: C.followers }} />{d.followers !== null ? num(d.followers) : '—'}</dd></div>
        <div><dt>{t('Average viewers')}</dt><dd><i style={{ background: C.viewers }} />{avg !== null ? num(avg) : '—'}</dd></div>
      </dl>
      <dl class="sr-profile-meta">
        {d.language && <div><dt>{t('Language')}</dt><dd>{languageName(d.language)}</dd></div>}
        {d.createdAt && <div><dt>{t('Created')}</dt><dd>{fullDay(d.createdAt)}</dd></div>}
        {role && <div><dt>{t('Status')}</dt><dd>{role}</dd></div>}
      </dl>
      {d.bio && <p class="sr-bio">{d.bio}</p>}
      <a class="sr-profile-link" href={`https://www.twitch.tv/${d.login}`} target="_blank" rel="noopener">{t('Twitch page')} <Icon name="external-link" size={14} /></a>
    </section>
  );
}

/** The games played most over everything known, as covers with their viewers, followers and hours. */
function TopGames({ all, colorOf, onTab }: Ctx) {
  const games = all.games.filter((g) => g.id).slice(0, 6);
  const avgOf = (g: (typeof games)[number]) => (g.recMs ? Math.round(g.watched / g.recMs) : null);
  const maxAvg = Math.max(1, ...games.map((g) => avgOf(g) ?? 0));
  const maxFol = Math.max(1, ...games.map((g) => Math.abs(g.fol)));
  const maxMs = Math.max(1, ...games.map((g) => g.ms));
  const w = (v: number, max: number) => `${Math.min(100, (Math.abs(v) / max) * 100).toFixed(1)}%`;
  return (
    <section class="card sr-block sr-topgames">
      <SectionHead title={t('Most streamed games')} to="games" onTab={onTab} />
      <Key items={[[C.viewers, t('Average viewers')], [C.followers, t('Followers')], ['var(--ink-2)', t('Time streamed')]]} />
      <ul class="sr-gcards">
        {games.map((g, i) => {
          const avg = avgOf(g);
          return (
            <li class="sr-gcard" style={{ '--k': i, '--c': colorOf(g.id) }} title={g.name}>
              {g.box ? <img src={boxArt(g.box, 144, 192)!} alt="" width={144} height={192} loading="lazy" /> : <span class="sr-gcard-art"><Icon name="device-gamepad-2" size={28} /></span>}
              <span class="sr-gcard-name">{g.name}</span>
              <span class="sr-rs-n v" style={{ '--w': w(avg ?? 0, maxAvg) }}><b>{avg !== null ? kilo(avg) : '—'}</b><i /></span>
              <span class={`sr-rs-n f${g.fol < 0 ? ' neg' : ''}`} style={{ '--w': w(g.fol, maxFol) }}><b>{g.folMs ? kilo(Math.round(g.fol)) : '—'}</b><i /></span>
              <span class="sr-rs-n t" style={{ '--w': w(g.ms, maxMs) }}><b>{t('{n} h', { n: num(Math.round(g.ms / HOUR)) })}</b><i /></span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const Row = ({ label, value, sub }: { label: string; value: ComponentChildren; sub?: string }) => (
  <div><dt>{label}{sub && <small>{sub}</small>}</dt><dd>{value}</dd></div>
);

/** How a stream of the range usually goes. */
function AverageStream({ a, range }: Ctx) {
  const withFol = a.streams.filter((s) => s.fol !== undefined);
  const fol = withFol.length ? Math.round(withFol.reduce((x, s) => x + s.fol!, 0) / withFol.length) : null;
  const v = a.viewers;
  return (
    <section class="card sr-block sr-kv">
      <SectionHead title={t('Average stream')} sub={range} />
      <dl>
        <Row label={t('Games streamed')} value={a.perStream.toLocaleString(LOCALE, { maximumFractionDigits: 1 })} />
        <Row label={t('Followers')} value={fol !== null ? signed(fol) : '—'} />
        <Row label={t('Duration')} value={hours(a.average)} />
        <Row label={t('Hours watched')} value={v ? num(Math.round(v.hoursWatched / v.streams)) : '—'} />
        <Row label={t('Longest stream')} value={a.longest ? hours(a.longest.end - a.longest.start) : '—'} sub={a.longest ? day(a.longest.start) : undefined} />
      </dl>
    </section>
  );
}

/** How the range went over all: days live, games, when it starts, breaks, VOD views. */
function Various({ a, range }: Ctx) {
  const perWeek = (a.daysLive / Math.max(1, a.span)) * 7;
  return (
    <section class="card sr-block sr-kv">
      <SectionHead title={t('Various metrics')} sub={range} />
      <dl>
        <Row label={t('Active days per week')} value={`${perWeek.toLocaleString(LOCALE, { maximumFractionDigits: 1 })} / 7`} />
        <Row label={t('Total games played')} value={num(a.games.length)} />
        <Row label={t('Usually starts at')} value={a.starts !== null ? clock(a.starts) : '—'} sub={a.ends !== null ? t('until about {time}', { time: clock(a.ends) }) : undefined} />
        <Row label={t('Longest break')} value={a.gap ? hours(a.gap.ms) : '—'} sub={a.gap ? `${day(a.gap.from)} – ${day(a.gap.to)}` : undefined} />
        <Row label={t('Overall activity')} value={t('{n} of {days} days', { n: num(a.daysLive), days: num(a.span) })} />
        {a.vodViews && <Row label={t('VOD views')} value={compact(a.vodViews.views)} />}
      </dl>
    </section>
  );
}

/** Their four most-watched clips. */
function PopularClips({ d, onTab }: Ctx) {
  const clips = (d.clips ?? []).slice().sort((p, q) => q.views - p.views).slice(0, 4);
  return (
    <section class="card sr-block sr-popclips wide">
      <SectionHead title={t('Popular clips')} to="clips" onTab={onTab} />
      <ul>
        {clips.map((c, i) => (
          <li style={{ '--k': i }}>
            <a href={`https://www.twitch.tv/${d.login}/clip/${c.slug}`} target="_blank" rel="noopener">
              <span class="sr-thumb">
                {c.thumb && <img src={c.thumb} alt="" width={480} height={272} loading="lazy" />}
                <small><Icon name="eye" size={12} /> {compact(c.views)}</small>
              </span>
              <b>{c.title || t('Untitled clip')}</b>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
