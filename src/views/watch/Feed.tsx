import type { JSX } from 'preact';
import { Icon } from '../../components/icons';
import { LoadError } from '../../components/LoadError';
import { ago } from '../../lib/github';
import { LOCALE, t } from '../../lib/i18n';
import { loadFeed, useFeed, type FeedChannel, type OnNow } from '../../lib/liveNow';
import { hours } from '../../lib/streamer';

/** The streamers you look up and the miner's channels: a banner for each that's live, saying what's going on, then the rest. */
export function Feed() {
  const { data, error } = useFeed();
  if (!data) return error ? <LoadError text={error} onRetry={() => void loadFeed()} /> : <Ghosts />;
  if (!data.length) {
    return (
      <section class="card wt-none fade-arrive-soft">
        <div>
          <h2>{t('No streamers here yet')}</h2>
          <p>{t('Look a channel up in Streamer stats and it shows here, with what’s on whenever it’s live.')}</p>
        </div>
        <a class="btn btn-primary" href="#/streamer"><Icon name="brand-twitch" size={18} /> {t('Streamer stats')}</a>
      </section>
    );
  }
  const live = data.filter((c) => c.stream), offline = data.filter((c) => !c.stream);
  return (
    <div class="fade-arrive-soft">
      {error && <p class="wt-stale" role="status">{t('This may be a little old: {reason}', { reason: error })}</p>}
      <section aria-labelledby="wt-live">
        <h2 class="section-title" id="wt-live">{t('Live now')}{live.length > 0 && <span class="wt-count">{live.length}</span>}</h2>
        {live.length ? <div class="wt-bans">{live.map((c, i) => <Banner key={c.login} c={c} s={c.stream!} lead={!i} />)}</div>
          : <p class="empty-note">{t('None of your streamers are live right now.')}</p>}
      </section>
      {offline.length > 0 && (
        <section class="section" aria-labelledby="wt-off">
          <h2 class="section-title" id="wt-off">{t('Offline')}<span class="wt-count">{offline.length}</span></h2>
          <div class="wt-offs">{offline.map((c) => <Offline key={c.login} c={c} />)}</div>
        </section>
      )}
    </div>
  );
}

const tint = (c: FeedChannel) => (c.color ? { '--c': c.color } : {}) as JSX.CSSProperties;

function Avatar({ c }: { c: FeedChannel }) {
  return c.avatar
    ? <img class="wt-avatar" src={c.avatar} alt="" width={40} height={40} loading="lazy" decoding="async" />
    : <span class="wt-avatar" aria-hidden="true">{c.name.slice(0, 1).toUpperCase()}</span>;
}

/** The stream's latest picture, edge to edge, and over it who it is, the title, the game with how long it's been on, and what came before. */
function Banner({ c, s, lead }: { c: FeedChannel; s: OnNow; lead: boolean }) {
  // Twitch takes a new picture every few minutes at the same address: the address changes with them
  const still = (w: number, h: number) => s.still && `${s.still.replace('1280x720', `${w}x${h}`)}?t=${Math.floor(Date.now() / 300_000)}`;
  return (
    <a class="wt-ban" style={tint(c)} data-lead={lead ? '' : undefined} href={`#/watch?channel=${c.login}`}>
      {s.still && (
        <img
          class="wt-ban-pic" src={still(1280, 720)!} srcset={`${still(640, 360)} 640w, ${still(1280, 720)} 1280w`}
          sizes={lead ? '(min-width: 760px) 1000px, 100vw' : '(min-width: 760px) 500px, 100vw'} alt="" decoding="async" loading={lead ? undefined : 'lazy'}
        />
      )}
      <span class="wt-ban-top">
        <span class="wt-tag"><span class="wt-dot" aria-hidden="true" /> {t('{n} watching', { n: s.viewers.toLocaleString(LOCALE) })}</span>
        <span class="wt-tag">{t('Live for {time}', { time: hours(Date.now() - s.since) })}</span>
      </span>
      <span class="wt-ban-in">
        {s.box && <img class="wt-box" src={s.box.replace(/-\d+x\d+(\.\w+)$/, '-144x192$1')} alt="" width={72} height={96} decoding="async" />}
        <span class="wt-ban-what">
          <span class="wt-ban-who"><Avatar c={c} /><strong>{c.name}</strong></span>
          {s.title && <span class="wt-ban-title" title={s.title}>{s.title}</span>}
          <span class="wt-ban-game">
            <b>{s.game ?? t('No category')}</b>
            {s.gameSince && s.game && <> · {t('for {time}', { time: hours(Date.now() - s.gameSince) })}</>}
          </span>
          {s.before.length > 0 && <span class="wt-ban-before">{t('Earlier: {games}', { games: s.before.join(', ') })}</span>}
        </span>
      </span>
    </a>
  );
}

/** Nothing to watch, so these open what the channel streams and when. */
function Offline({ c }: { c: FeedChannel }) {
  return (
    <a class="wt-off-ban" style={tint(c)} href={`#/streamer?channel=${c.login}`}>
      {c.banner && <img class="wt-ban-pic" src={c.banner} alt="" loading="lazy" decoding="async" />}
      <Avatar c={c} />
      <span class="wt-off-what">
        <strong>{c.name}</strong>
        {c.last && <span>{t('Last live {when}', { when: ago(new Date(c.last.at).toISOString()) })}{c.last.game && ` · ${c.last.game}`}</span>}
        {c.last?.title && <span title={c.last.title}>{c.last.title}</span>}
      </span>
    </a>
  );
}

const Ghosts = () => (
  <div class="wt-bans" aria-hidden="true">
    <span class="wt-ban ghost" data-lead="" /><span class="wt-ban ghost" /><span class="wt-ban ghost" />
  </div>
);
