// Streamer stats, one stream: laid out like TwitchTracker's stream page. Its figures in tiles, when it started and
// ended, its viewers over its length with the game changes, followers and title changes along them, then its titles
// and games; beside them, its video and the clips made during it.
import { useState } from 'preact/hooks';
import { navigate } from '../../lib/router';
import { formatDate, timeLabel } from '../../lib/dates';
import { boxArt, clipsDuring, followersOver, gameName, hours, playedIn, watchedIn, type Stream, type Streamer as Data } from '../../lib/streamer';
import { compact } from '../../lib/twitch';
import { tipProps, useWidth } from '../../components/charts';
import { Icon } from '../../components/icons';
import { t } from '../../lib/i18n';
import { C, HOUR, Key, MIN, SectionHead, Tile, Tip, fixed, hm, kilo, num, signed } from './shared';

interface Props { d: Data; s: Stream; colorOf: (g: string) => string; onBack: () => void; onGo: (s: Stream) => void }

/** a moment of the stream the long way: Sun 29 Nov, 17:18 */
const when = (ms: number) => `${formatDate(ms, { weekday: 'short', day: 'numeric', month: 'short' })}, ${timeLabel(ms)}`;
/** how far into the stream: 1h20m */
const into = (s: Stream, ms: number) => hm(Math.max(0, ms - s.start));
/** a round length for the axis: 30m, 1h, 1h 30m */
const run = (ms: number) => {
  const m = Math.round(ms / MIN), h = Math.floor(m / 60);
  return !h ? t('{m}m', { m }) : m % 60 ? t('{h}h {m}m', { h, m: m % 60 }) : t('{h}h', { h });
};

export function StreamPage({ d, s, colorOf, onBack, onGo }: Props) {
  const i = d.streams.indexOf(s);
  const older = d.streams[i + 1] ?? null;
  const newer = i > 0 ? d.streams[i - 1] : null;
  const clips = clipsDuring(d, s);
  return (
    <article class="sr-sp" aria-label={t('Stream on {date}', { date: formatDate(s.start, { day: 'numeric', month: 'long', year: 'numeric' }) })}>
      <header class="sr-sp-head">
        <button class="btn btn-quiet sr-sp-back" onClick={onBack}><Icon name="arrow-left" size={18} /> {t('Back')}</button>
        <h2>
          <small>{t('Stream on')}</small>
          {formatDate(s.start, { day: 'numeric', month: 'long', year: 'numeric' })}
          {s.live && <em class="sr-live-pill">{t('Live')}</em>}
        </h2>
        <nav class="sr-sp-nav" aria-label={t('Other streams')}>
          <button class="btn btn-quiet" disabled={!older} onClick={() => older && onGo(older)} title={older ? when(older.start) : undefined}>
            <Icon name="chevron-left" size={18} /> {t('Older')}
          </button>
          <button class="btn btn-quiet" disabled={!newer} onClick={() => newer && onGo(newer)} title={newer ? when(newer.start) : undefined}>
            {t('Newer')} <Icon name="chevron-right" size={18} />
          </button>
        </nav>
      </header>
      <div class="sr-sp-body">
        <div class="sr-sp-main">
          <Summary s={s} />
          <ViewerChart d={d} s={s} colorOf={colorOf} />
          <Titles s={s} />
          <Played d={d} s={s} colorOf={colorOf} />
        </div>
        <div class="sr-sp-side">
          <Video d={d} s={s} thumb={clips.find((c) => c.thumb)?.thumb ?? null} />
          <Clips d={d} s={s} clips={clips} />
        </div>
      </div>
    </article>
  );
}

/** The stream in six figures, then when it started and ended. */
function Summary({ s }: { s: Stream }) {
  const len = Math.max(0, s.end - s.start);
  const watched = watchedIn(s, s.start, s.end);
  const fol = followersOver(s);
  const perHour = fol !== null && len >= HOUR / 4 ? fol / (len / HOUR) : null;
  return (
    <section class="card sr-block sr-sp-sum">
      <SectionHead title={t('Stream summary')} />
      <div class="sr-tiles six">
        <Tile k={0} color={C.hours} label={t('Stream duration')} value={hm(len)} />
        <Tile k={1} color={C.viewers} label={t('Average viewers')} value={s.avg !== undefined ? num(s.avg) : '—'} />
        <Tile k={2} color={C.peak} label={t('Peak viewers')} value={s.peak !== undefined ? num(s.peak) : '—'} />
        <Tile k={3} color={C.watched} label={t('Hours watched')} value={watched !== null ? num(Math.round(watched / HOUR)) : '—'} />
        <Tile k={4} color={C.followers} label={t('Followers gained')} value={fol !== null ? signed(fol) : '—'} />
        <Tile k={5} color={C.followers} label={t('Followers per hour')} value={perHour !== null ? fixed(perHour, 1) : '—'} />
      </div>
      <p class="sr-sp-when">
        <span><b>{when(s.start)}</b><small>{t('Started')}</small></span>
        <i aria-hidden="true" />
        {s.live
          ? <span class="end"><b><span class="tw-live" aria-hidden="true" />{t('Live now')}</b><small>{t('{h} so far', { h: hours(len) })}</small></span>
          : <span class="end"><b>{when(s.end)}</b><small>{t('Ended')}</small></span>}
      </p>
      {s.avg === undefined && <p class="sr-small">{t('Viewers weren’t counted during this stream.')}</p>}
    </section>
  );
}

/** a round step for an axis about this long */
function niceStep(x: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, x)));
  const m = x / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/**
 * The stream's viewers over its length, like TwitchTracker's chart: the line with its peak and average marked, a
 * dashed line where the game changed (named along it), the followers gained between points as bars under it, and a
 * dot on top for each title change.
 */
function ViewerChart({ d, s, colorOf }: { d: Data; s: Stream; colorOf: (g: string) => string }) {
  const [ref, W] = useWidth();
  const pts = s.curve ?? [];
  const len = Math.max(1, s.end - s.start);
  const games = s.segs.filter(([, , ms]) => ms > 0);
  if (pts.length < 2) {
    return (
      <section class="card sr-block sr-sp-chart">
        <SectionHead title={t('Chart')} />
        <div ref={ref} class="sr-strip big" aria-hidden="true">
          {games.map(([g, , ms], k) => <i style={{ flexGrow: ms / len, background: colorOf(g), '--k': k }} />)}
        </div>
        <Key items={[...new Map(games.map(([g]) => [g, colorOf(g)])).entries()].map(([g, c]) => [c, gameName(d, g)])} />
        <p class="sr-small">
          {s.sg ? t('Only this stream’s totals are known, not its viewers minute by minute.') : t('Its viewers weren’t recorded minute by minute.')}
          {d.recordingSince && !s.sg ? ` ${t('Streams are recorded here from now on, every 5 minutes while it’s live.')}` : ''}
        </p>
      </section>
    );
  }

  const span = len / MIN;
  // followers gained since the point before, where both counts are known
  const gains = pts.map((p, k) => (k && typeof p[2] === 'number' && typeof pts[k - 1][2] === 'number' ? p[2] - pts[k - 1][2]! : null));
  const hasGains = gains.some((g) => g !== null && g !== 0);
  const titles = (s.titles ?? []).filter(([at]) => at <= s.end);
  const narrow = W < 560;
  const L = 44, R = 12, T = titles.length ? 22 : 8;
  const PH = narrow ? 170 : 230;
  const FB = hasGains ? 44 : 0, GAP = hasGains ? 12 : 0;
  const stripY = T + PH + 3;
  const bandTop = stripY + 4 + GAP;
  const axisY = bandTop + FB + 16;
  const H = axisY + 16;
  const pw = Math.max(0, W - L - R);
  const x = (m: number) => L + Math.min(1, Math.max(0, m / span)) * pw;
  const xAt = (ms: number) => x((ms - s.start) / MIN);

  const peak = Math.max(s.peak ?? 0, ...pts.map((p) => p[1]));
  const avg = s.avg ?? Math.round(pts.reduce((a, p) => a + p[1], 0) / pts.length);
  const step = niceStep(peak / 3);
  const top = Math.max(step, Math.ceil((peak * 1.08) / step) * step);
  const y = (v: number) => T + PH - (v / top) * PH;
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  const line = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const area = `${line}L${x(pts[pts.length - 1][0]).toFixed(1)},${T + PH}L${x(pts[0][0]).toFixed(1)},${T + PH}Z`;
  // the average's label goes under its line when it would sit on the peak's
  const avgBelow = y(avg) - y(peak) < 16;

  // the followers band: gains up from its zero line, losses down, each scaled to the biggest
  const up = Math.max(0, ...gains.map((g) => g ?? 0)), down = Math.max(0, ...gains.map((g) => -(g ?? 0)));
  const zero = bandTop + (FB * up) / Math.max(1, up + down);
  const unit = FB / Math.max(1, up + down);
  const bw = Math.max(2, Math.min(10, (pw / pts.length) * 0.6));

  // the game changes, each named along its line, as long as names don't run into each other
  const changes = games.filter(([g], k) => k === 0 || g !== games[k - 1][0]);
  let lastLabel = -Infinity;
  const labels = changes.map(([, at]) => {
    const lx = x(at / MIN);
    const show = lx - lastLabel >= 16 && lx <= L + pw - 10;
    if (show) lastLabel = lx;
    return show;
  });
  const fit = Math.max(6, Math.floor((PH - 12) / 6.5));
  const short = (name: string) => (name.length > fit ? name.slice(0, fit - 1) + '…' : name);

  // the time of day along the bottom at round hours, and how long it had run under it
  const stepMin = [15, 30, 60, 120, 180, 240, 360, 720].find((m) => (pw / span) * m >= (narrow ? 54 : 70)) ?? 1440;
  const stepMs = stepMin * MIN;
  const tzo = new Date(s.start).getTimezoneOffset() * MIN;
  const clocks: number[] = [];
  for (let at = Math.ceil((s.start - tzo) / stepMs) * stepMs + tzo; at <= s.end; at += stepMs) clocks.push(at);
  const runs: number[] = [];
  for (let at = s.start + stepMs; at < s.end - stepMs / 3; at += stepMs) runs.push(at);
  const anchor = (px: number) => (px < L + 18 ? 'start' : px > L + pw - 18 ? 'end' : 'middle');

  const gameAt = (m: number) => s.segs.find(([, at, ms]) => m * MIN >= at && m * MIN < at + ms)?.[0] ?? s.segs[s.segs.length - 1]?.[0] ?? '';
  const colW = pw / pts.length;

  return (
    <section class="card sr-block sr-sp-chart">
      <SectionHead title={t('Chart')} sub={t('Viewers every few minutes, the games and what changed along the way')} />
      <Key items={[
        [C.viewers, t('Viewers')],
        ...(hasGains ? [[C.followers, t('Followers gained')] as [string, string]] : []),
        ...(titles.length ? [[C.watched, t('Title changed')] as [string, string]] : []),
      ]} />
      <div ref={ref} class="chart sr-sp-plot">
        {W > 0 && (
          <svg width={W} height={H} role="img" aria-label={t('Viewers during the stream')}>
            {ticks.map((v) => (
              <>
                <line x1={L} x2={L + pw} y1={y(v)} y2={y(v)} class="grid" />
                <text x={L - 6} y={y(v) + 4} class="tick" text-anchor="end">{kilo(v)}</text>
              </>
            ))}
            <path d={area} class="sr-sp-area" />
            <path d={line} class="sr-sp-line" pathLength={1} />
            <line x1={L} x2={L + pw} y1={y(peak)} y2={y(peak)} class="sr-sp-mark peak" />
            <text x={L + pw - 4} y={y(peak) - 5} class="sr-sp-mark-t" text-anchor="end">{t('Max')} {num(peak)}</text>
            <line x1={L} x2={L + pw} y1={y(avg)} y2={y(avg)} class="sr-sp-mark" />
            <text x={L + pw - 4} y={avgBelow ? y(avg) + 13 : y(avg) - 5} class="sr-sp-mark-t" text-anchor="end">{t('Avg')} {num(avg)}</text>

            {changes.map(([g, at], k) => {
              const gx = x(at / MIN);
              return (
                <g class="sr-sp-game" style={{ '--c': colorOf(g) }}>
                  {k > 0 && <line x1={gx} x2={gx} y1={T} y2={T + PH} />}
                  {labels[k] && <text transform={`translate(${(gx + 5).toFixed(1)},${T + 6}) rotate(90)`}>{short(gameName(d, g))}</text>}
                </g>
              );
            })}
            {games.map(([g, at, ms]) => (
              <rect x={x(at / MIN)} y={stripY} width={Math.max(1, x((at + ms) / MIN) - x(at / MIN) - 1)} height={4} rx={1} fill={colorOf(g)} />
            ))}

            {hasGains && (
              <>
                <line x1={L} x2={L + pw} y1={zero} y2={zero} class="grid" />
                {up > 0 && <text x={L - 6} y={bandTop + 9} class="tick" text-anchor="end">{signed(up)}</text>}
                {down > 0 && <text x={L - 6} y={bandTop + FB} class="tick" text-anchor="end">{signed(-down)}</text>}
                {gains.map((g, k) => g ? (
                  <rect class={g > 0 ? 'sr-sp-gain' : 'sr-sp-loss'} x={x(pts[k][0]) - bw / 2} width={bw} y={g > 0 ? zero - g * unit : zero} height={Math.max(1, Math.abs(g) * unit)} rx={1} />
                ) : null)}
              </>
            )}

            {clocks.map((at) => (
              <>
                <line x1={xAt(at)} x2={xAt(at)} y1={T + PH} y2={T + PH + 3} class="grid" />
                <text x={xAt(at)} y={axisY - 2} class="tick" text-anchor={anchor(xAt(at))}>{timeLabel(at)}</text>
              </>
            ))}
            {runs.map((at) => <text x={xAt(at)} y={axisY + 13} class="tick sr-sp-run" text-anchor={anchor(xAt(at))}>{run(at - s.start)}</text>)}

            {pts.map((p, k) => {
              const at = s.start + p[0] * MIN;
              const g = gameAt(p[0]);
              return (
                <g class="tw-col" {...tipProps(() => (
                  <Tip
                    title={`${timeLabel(at)} · ${t('{t} in', { t: into(s, at) })}`}
                    rows={[[t('Watching'), num(p[1]), true], gains[k] !== null && [t('Followers'), signed(gains[k]!)]]}
                    games={[[colorOf(g), gameName(d, g), '']]}
                  />
                ), `${timeLabel(at)}: ${num(p[1])}`)}>
                  <rect x={x(p[0]) - colW / 2} y={T} width={colW} height={bandTop + FB - T} fill="transparent" />
                  <line x1={x(p[0])} x2={x(p[0])} y1={T} y2={T + PH} class="tw-guide" />
                </g>
              );
            })}

            {titles.map(([at, title], k) => (
              <circle
                class="sr-sp-title-dot"
                cx={xAt(at)}
                cy={T / 2}
                r={4.5}
                {...tipProps(() => <Tip title={k ? t('Title changed at {time}', { time: timeLabel(at) }) : t('Title at {time}', { time: timeLabel(at) })} rows={[[title, '']]} />, title)}
              />
            ))}
          </svg>
        )}
      </div>
      {!hasGains && s.live && <p class="sr-small">{t('Followers along the stream show once a few minutes are recorded.')}</p>}
    </section>
  );
}

/** Each title the stream had and when it was set; the one it ended with when changes weren't recorded. */
function Titles({ s }: { s: Stream }) {
  const titles: [number, string][] = s.titles?.length ? s.titles : s.title ? [[s.start, s.title]] : [];
  if (!titles.length) return null;
  return (
    <section class="card sr-block sr-sp-titles">
      <SectionHead title={t('Stream title changes')} />
      <ol>
        {titles.map(([at, title], k) => (
          <li style={{ '--k': k }}>
            <time>{timeLabel(at)}<small>{t('{t} in', { t: into(s, at) })}</small></time>
            <span>{title}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The games, each once, with how long each was played and how many watched it. */
function Played({ d, s, colorOf }: { d: Data; s: Stream; colorOf: (g: string) => string }) {
  const len = Math.max(1, s.end - s.start);
  const played = playedIn(s);
  if (!played.length) return null;
  return (
    <section class="card sr-block sr-sp-games">
      <SectionHead title={t('Played games')} />
      <ul>
        {played.map((p, k) => {
          const art = p.id ? boxArt(d.games[p.id]?.[1] ?? null, 52, 72) : null;
          return (
            <li style={{ '--c': colorOf(p.id), '--k': k }}>
              {art ? <img class="sr-box" src={art} alt="" width={39} height={54} loading="lazy" /> : <span class="sr-box"><Icon name="device-gamepad-2" size={16} /></span>}
              <span class="sr-game">
                <b>{gameName(d, p.id)}</b>
                <small>{t('from {time}', { time: timeLabel(p.first) })} · {hours(p.ms)}</small>
                <i class="sr-sp-share" aria-hidden="true"><i style={{ width: `${(p.ms / len) * 100}%` }} /></i>
              </span>
              <span class="sr-sp-games-n">
                <b>{Math.round((p.ms / len) * 100)}%</b>
                {p.avg !== null && <small>{t('{n} avg viewers', { n: num(p.avg) })}</small>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Where the stream can be watched: live, its VOD, or the channel's past broadcasts once Twitch has let the VOD go. */
function Video({ d, s, thumb }: { d: Data; s: Stream; thumb: string | null }) {
  const href = s.live ? `https://www.twitch.tv/${d.login}` : s.vod ? `https://www.twitch.tv/videos/${s.vod}` : null;
  const still = s.live ? `https://static-cdn.jtvnw.net/previews-ttv/live_user_${d.login}-440x248.jpg?t=${Math.floor(d.now / MIN)}` : thumb;
  return (
    <section class="card sr-block sr-sp-video">
      <SectionHead title={t('Video')} />
      {href ? (
        <a class="sr-sp-still" href={href} target="_blank" rel="noopener" aria-label={s.live ? t('Watch live') : t('Watch the VOD')}>
          {still && <img src={still} alt="" width={440} height={248} loading="lazy" />}
          <span><Icon name="player-play" size={24} /></span>
        </a>
      ) : null}
      {href ? (
        <a class="btn btn-primary" href={href} target="_blank" rel="noopener">
          <Icon name="player-play" size={18} /> {s.live ? t('Watch live') : t('Watch the VOD')}
        </a>
      ) : (
        <>
          <p class="sr-small">{t('Twitch no longer keeps this stream’s VOD.')}</p>
          <a class="btn btn-quiet" href={`https://www.twitch.tv/${d.login}/videos?filter=archives`} target="_blank" rel="noopener">
            <Icon name="external-link" size={18} /> {t('Past broadcasts on Twitch')}
          </a>
        </>
      )}
      {s.live && <button class="btn btn-quiet" onClick={() => navigate(`watch?channel=${d.login}`)}><Icon name="player-play" size={18} /> {t('Watch here')}</button>}
      {s.views !== undefined && <p class="sr-small">{t('{n} views of the VOD', { n: num(s.views) })}</p>}
    </section>
  );
}

/** The clips made during the stream, most-watched first. */
function Clips({ d, s, clips }: { d: Data; s: Stream; clips: ReturnType<typeof clipsDuring> }) {
  const [all, setAll] = useState(false);
  const shown = all ? clips : clips.slice(0, 6);
  return (
    <section class="card sr-block sr-sp-clips">
      <SectionHead title={t('Clips')} sub={clips.length ? undefined : t('Only the channel’s most-watched clips are looked through.')} />
      {clips.length ? (
        <ul>
          {shown.map((c, k) => (
            <li>
              <a class="sr-clip" style={{ '--k': k }} href={`https://www.twitch.tv/${d.login}/clip/${c.slug}`} target="_blank" rel="noopener">
                <span class="sr-thumb">
                  {c.thumb && <img src={c.thumb} alt="" width={480} height={272} loading="lazy" />}
                  <small>{c.secs}s</small>
                </span>
                <span class="sr-clip-text">
                  <b>{c.title || t('Untitled clip')}</b>
                  <small>{timeLabel(c.at)} · {t('{t} in', { t: into(s, c.at) })}</small>
                </span>
                <span class="sr-clip-v"><Icon name="eye" size={14} />{compact(c.views)}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p class="sr-small">{t('No popular clips from this stream.')}</p>
      )}
      {clips.length > shown.length && (
        <button class="btn btn-quiet sr-more" onClick={() => setAll(true)}>{t('Show all {n}', { n: num(clips.length) })}</button>
      )}
    </section>
  );
}
