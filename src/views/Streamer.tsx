import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { goBack, navigate } from '../lib/router';
import { PALETTE, analyse, career, forget, gameColors, rememberLookup, useChoices, useHistory, useStreamer, withHistory, type Choice, type Stream, type Streamer as Data } from '../lib/streamer';
import { useArtColors } from '../lib/artColor';
import { compact, useMinerShown } from '../lib/twitch';
import { RevealStack } from '../components/charts';
import { PageHead } from '../components/PageHead';
import { Icon } from '../components/icons';
import { Sky } from '../components/Sky';
import { StatGhosts } from '../components/StatGhosts';
import { ChannelNames, CHANNEL_NAMES } from '../components/ChannelNames';
import { t } from '../lib/i18n';
import { RANGES, TABS, day, num, tracked, type Ctx, type Tab } from './streamer/shared';
import { StreamPage } from './streamer/StreamPage';
import { OverviewTab } from './streamer/Overview';
import { StreamsTab } from './streamer/StreamsTab';
import { GamesTab } from './streamer/GamesTab';
import { StatsTab } from './streamer/StatsTab';
import { ClipsTab } from './streamer/ClipsTab';
import '../styles/stats.css';
import '../styles/twitch.css';
import '../styles/streamer.css';

const OTHER = 'color-mix(in oklab, var(--ink-3) 55%, var(--surface))';
/** the range a tab opens on: the last month on the overview, everything known on the rest */
const rangeFor = (tab: Tab) => (tab === 'overview' ? '30' : 'all');

/** The page is Twitch purple, like Channel points; charts and tooltips read the accent from the root. */
function useAccent() {
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--accent', 'var(--emo-fear)');
    return () => root.removeProperty('--accent');
  }, []);
}

/**
 * What a Twitch channel streams, laid out like TwitchTracker: a header with the channel and its tabs (Overview,
 * Streams, Games, Statistics, Clips). Pick one of the miner's channels or type any other.
 */
export function Streamer({ query }: { query: URLSearchParams }) {
  useAccent();
  const [again, setAgain] = useState(0);
  const choices = useChoices(again, !!useMinerShown());
  const picked = query.get('channel')?.toLowerCase() || null;
  const login = picked ?? choices.data?.[0]?.login ?? null;
  const { data, error, loading } = useStreamer(login, again);
  const tab: Tab = TABS.find((x) => x[0] === query.get('tab'))?.[0] ?? 'overview';
  const rangeId = RANGES.some((r) => r[0] === query.get('range')) ? query.get('range')! : rangeFor(tab);
  const [typed, setTyped] = useState('');
  // a stream opened on its own page: its start, in the address so the back button closes it
  const at = Number(query.get('stream')) || null;

  /** to a channel, a range and a tab; each tab opens on its own range unless one is given */
  const go = (channel: string | null, range: string | null = rangeId, to: Tab = tab) => {
    const q = new URLSearchParams();
    if (channel) q.set('channel', channel);
    if (to !== 'overview') q.set('tab', to);
    if (range && range !== rangeFor(to)) q.set('range', range);
    const qs = q.toString();
    navigate(`streamer${qs ? '?' + qs : ''}`, true);
  };
  /** a stream's own page, over the tab it was opened from (or in its place, for the one before or after) */
  const openStream = (s: Stream, replace = false) => {
    const q = new URLSearchParams(query);
    if (login) q.set('channel', login);
    q.set('stream', String(s.start));
    navigate(`streamer?${q}`, replace);
  };
  const closeStream = () => {
    const q = new URLSearchParams(query);
    q.delete('stream');
    const qs = q.toString();
    goBack(`streamer${qs ? '?' + qs : ''}`);
  };
  const find = (e: Event) => {
    e.preventDefault();
    const name = typed.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '').replace(/\/.*$/, '').toLowerCase();
    if (!name) return;
    setTyped('');
    go(name);
  };
  const retry = () => {
    if (login) forget(login);
    setAgain((n) => n + 1);
  };

  // the typed channel joins the chips while it's shown, so it can be seen picked
  const list: Choice[] = choices.data ?? [];
  const chips = login && !list.some((c) => c.login === login) ? [...list, { login, name: data?.login === login ? data.name : login, live: null, mining: false }] : list;
  const shown = data && data.login === login ? data : null;
  // a channel that has stats joins this member's own list (on this device)
  useEffect(() => { if (shown) rememberLookup(shown.login); }, [shown?.login]);

  return (
    <div class="page stats-page tw-page sr-page sr-stats">
      <div class="journal-top stats-top" style={{ '--sky': 'var(--emo-fear)' }}>
        <Sky world="fear" letters="stream" />
        <PageHead
          title={t('Streamer stats')}
          back={() => goBack()}
          wheel
          world="fear"
          subtitle={shown ? <Status d={shown} /> : t('A channel’s whole career, and what it plays, when and for how long')}
        />
        <form class="sr-find" onSubmit={find} role="search">
          <label class="search">
            <Icon name="search" size={18} />
            <input
              type="search"
              value={typed}
              onInput={(e) => setTyped(e.currentTarget.value)}
              placeholder={t('Any Twitch channel')}
              aria-label={t('Any Twitch channel')}
              list={CHANNEL_NAMES}
              autocomplete="off"
              autocapitalize="off"
              spellcheck={false}
              enterKeyHint="search"
            />
          </label>
          <ChannelNames />
          <button class="btn btn-primary" disabled={!typed.trim()}>{t('Look up')}</button>
        </form>
        {chips.length > 0 && (
          <div class="chips filters scroll-x fade-arrive-soft" role="toolbar" aria-label={t('Channel')}>
            {chips.map((c) => (
              <button class="chip" aria-pressed={c.login === login} onClick={() => go(c.login)} title={c.live ? t('Live: {game}', { game: c.live.game ?? '—' }) : undefined}>
                {c.live && <span class="tw-live" aria-label={t('live')} />}{c.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {shown ? (
        <Report
          key={shown.login} d={shown} tab={tab} rangeId={rangeId} stale={loading}
          onRange={(id) => go(login, id)} onTab={(to) => go(login, null, to)}
          at={at} onOpen={openStream} onClose={closeStream}
        />
      ) : error ? (
        <div class="empty">
          <h2 class="title-s">{t('No stats for {name}', { name: login ?? '' })}</h2>
          <p>{error}</p>
          <button class="btn btn-quiet" onClick={retry}><Icon name="refresh" size={18} /> {t('Try again')}</button>
        </div>
      ) : !login && !choices.loading ? (
        <p class="empty-note center">{t('Type a channel to see what it streams.')}</p>
      ) : (
        <>
          {/* a channel nobody has asked for lately can take the server a while */}
          {login && <p class="empty-note center loading-note">{t('Reading {name}’s streams…', { name: login })}</p>}
          <StatGhosts top={148} tiles={4} />
        </>
      )}
    </div>
  );
}

function Status({ d }: { d: Data }) {
  if (d.live) {
    return (
      <>
        <span class="tw-live" aria-hidden="true" />
        {d.live.game
          ? t('Live now: {game} for {n} viewers', { game: d.live.game, n: num(d.live.viewers) })
          : t('Live now for {n} viewers', { n: num(d.live.viewers) })}
      </>
    );
  }
  const last = d.streams.find((s) => !s.live);
  return <>{last ? t('{name} · last live {date}', { name: d.name, date: day(last.end) }) : d.name}</>;
}

interface ReportProps {
  d: Data; tab: Tab; rangeId: string; stale: boolean;
  onRange: (id: string) => void; onTab: (tab: Tab) => void;
  /** the start of the stream open on its own page */
  at: number | null; onOpen: (s: Stream, replace?: boolean) => void; onClose: () => void;
}

function Report({ d: report, tab, rangeId, onRange, onTab, stale, at, onOpen, onClose }: ReportProps) {
  const r = RANGES.find((x) => x[0] === rangeId)!;
  const days = r[5];
  // the report with every stream SullyGnome has, so each card reads the whole career
  const h = useHistory(report.login, !!report.history);
  // (worked out again only when new streams arrive, not on every poll)
  const d = useMemo(() => withHistory(report, h.data), [report, h.data?.streams]);
  const a = useMemo(() => analyse(d, days), [d, days]);
  const all = useMemo(() => (days === null ? a : analyse(d, null)), [d, a, days]);
  const c = useMemo(() => career(d), [d]);
  const colors = useMemo(() => gameColors(d.streams, d.clips ?? []), [d]);
  const arts = useArtColors(useMemo(() => [...new Set(Object.values(d.games).map((g) => g[1]).filter((u): u is string => !!u))], [d]));
  // each game in the colour of its box art, leaning a little to the page's purple; games without art keep a palette colour
  const colorOf = (g: string) => {
    const art = d.games[g]?.[1] && arts.get(d.games[g][1]!);
    if (art) return `color-mix(in oklab, ${art} 80%, var(--accent))`;
    if (colors.has(g)) return `var(--emo-${colors.get(g)})`;
    if (g.startsWith('name:')) return `var(--emo-${PALETTE[[...g].reduce((n, ch) => n + ch.charCodeAt(0), 0) % PALETTE.length]})`;
    return OTHER;
  };
  const x: Ctx = {
    d, a, all, r, colorOf, colors, onRange, onTab, onOpen: (s) => onOpen(s),
    range: days ? r[3] : t('since {date}', { date: day(a.from) }),
    loading: h.loading && !!d.history,
  };
  const tabs = TABS.filter(([id]) => id !== 'clips' || c.clips.length > 0);
  const stream = at === null ? null : d.streams.find((s) => s.start === at) ?? null;

  // a stream's page opens at its top; closing it goes back to where the tab was
  const page = useRef<HTMLDivElement>(null);
  const was = useRef(at);
  useLayoutEffect(() => {
    const before = was.current;
    was.current = at;
    if (at === before) return;
    if (at !== null) {
      const top = page.current?.getBoundingClientRect().top;
      if (top !== undefined && (top < 0 || top > innerHeight / 2)) window.scrollTo({ top: Math.max(0, scrollY + top - 12), behavior: 'instant' });
    } else {
      const y = history.state?.mmY;
      if (typeof y === 'number') requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
    }
  }, [at]);

  return (
    <div class={stale ? 'sr-stale' : ''}>
      <Hero d={d} tab={tab} tabs={tabs} onTab={onTab} />
      <div ref={page} class="sr-panel" role="tabpanel" aria-label={TABS.find((t_) => t_[0] === tab)?.[1]}>
        {at !== null ? (
          stream ? (
            <StreamPage key={at} d={d} s={stream} colorOf={colorOf} onBack={onClose} onGo={(s) => onOpen(s, true)} />
          ) : (
            <section class="card sr-note">
              <p>{h.loading ? t('Loading the history…') : t('This stream isn’t among the ones known for {name}.', { name: d.name })}</p>
              <button class="btn btn-quiet" onClick={onClose}><Icon name="arrow-left" size={18} /> {t('Back')}</button>
            </section>
          )
        ) : (
          <RevealStack key={tab}>
            {tab === 'overview' ? <OverviewTab {...x} />
              : tab === 'streams' ? <StreamsTab {...x} />
              : tab === 'games' ? <GamesTab {...x} />
              : tab === 'stats' ? <StatsTab {...x} />
              : <ClipsTab {...x} c={c} />}
            {h.data && !h.data.known && <p class="sr-small sr-unknown wide">{t('No earlier history was found for this channel.')}</p>}
          </RevealStack>
        )}
      </div>
    </div>
  );
}

/** The channel's header: its banner behind, the avatar (marked when live), the name, the tabs and its rank on Twitch. */
function Hero({ d, tab, tabs, onTab }: { d: Data; tab: Tab; tabs: [Tab, string][]; onTab: (tab: Tab) => void }) {
  const rank = tracked(d).rank;
  const back = d.banner ?? d.avatar;
  return (
    <section class="sr-hero">
      {back && <span class={d.banner ? 'sr-hero-bg' : 'sr-hero-bg blur'} style={{ backgroundImage: `url("${back}")` }} aria-hidden="true" />}
      <div class="sr-hero-in">
        <span class="sr-hero-avatar">
          {d.avatar ? <img src={d.avatar} alt="" width={96} height={96} /> : <span />}
          {d.live && <em class="sr-live-pill">{t('Live')}</em>}
        </span>
        <div class="sr-hero-text">
          <h2 class="sr-hero-name">
            <a href={`https://www.twitch.tv/${d.login}`} target="_blank" rel="noopener" title={t('Open on Twitch')}>{d.name}</a>
          </h2>
          <nav class="sr-tabs scroll-x" role="tablist" aria-label={t('Streamer stats')}>
            {tabs.map(([id, name]) => <button role="tab" aria-selected={id === tab} onClick={() => onTab(id)}>{name}</button>)}
          </nav>
        </div>
        {rank !== null && (
          <span class="sr-rank" title={t('Rank on Twitch over the last 30 days')}>
            <small>{t('Rank')}</small><Icon name="crown" size={16} stroke={2} /><b>{rank > 9999 ? compact(rank) : num(rank)}</b>
          </span>
        )}
      </div>
    </section>
  );
}
