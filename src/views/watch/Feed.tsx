import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../../components/icons';
import { LoadError } from '../../components/LoadError';
import { connectTwitch, disconnectTwitch, loadFollows, useFollows, type Followed, type LiveChannel } from '../../lib/follows';
import { LOCALE, t } from '../../lib/i18n';
import { toast } from '../../lib/store';
import { hours } from '../../lib/streamer';

/** How many offline channels show before "Show all". */
const SOME = 24;

/** Every channel you follow on Twitch: a card for each that's live, most watched first, then the ones that aren't. */
export function Feed() {
  const { data, error } = useFollows();
  // back from Twitch: only a sign-in that didn't happen is worth a word; the address loses its ?twitch= either way
  useEffect(() => {
    const r = new URLSearchParams(location.hash.split('?')[1]).get('twitch');
    if (!r) return;
    if (r !== 'connected') toast(r === 'cancelled' ? t('Twitch login cancelled') : t('Couldn’t connect Twitch — try again'));
    history.replaceState(history.state, '', '#/watch');
  }, []);

  if (!data) return error ? <LoadError text={error} onRetry={() => void loadFollows()} /> : <Ghosts />;
  if (!data.configured) return <p class="empty-note center fade-arrive-soft">{t('Twitch login isn’t set up on this server.')}</p>;
  if (!data.connected) {
    return (
      <section class="card wt-connect fade-arrive-soft">
        <div>
          <h2>{data.expired ? t('Twitch signed you out') : t('See who’s live')}</h2>
          <p>{t('Connect Twitch to see every channel you follow that’s live now. It can only read the list of channels you follow.')}</p>
        </div>
        <button class="btn btn-primary" onClick={connectTwitch}><Icon name="brand-twitch" size={18} /> {t('Connect Twitch')}</button>
      </section>
    );
  }

  const live = data.live ?? [], offline = data.offline ?? [];
  const disconnect = () => disconnectTwitch().then(() => toast(t('Twitch disconnected')), (e: Error) => toast(e.message));
  return (
    <div class="fade-arrive-soft">
      {error && <p class="wt-stale" role="status">{t('This may be a little old: {reason}', { reason: error })}</p>}
      <section aria-labelledby="wt-live">
        <h2 class="section-title" id="wt-live">{t('Live now')}{live.length > 0 && <span class="wt-count">{live.length}</span>}</h2>
        {live.length > 0 ? <div class="wt-feed">{live.map((c) => <Card key={c.login} c={c} />)}</div>
          : <p class="empty-note">{offline.length ? t('Nobody you follow is live right now.') : t('You don’t follow anyone on Twitch yet.')}</p>}
      </section>
      {offline.length > 0 && <Offline channels={offline} />}
      <p class="wt-account">
        {t('Connected as {name}', { name: data.user || 'Twitch' })}
        <button class="btn btn-quiet btn-s" onClick={disconnect}>{t('Disconnect')}</button>
      </p>
    </div>
  );
}

function Avatar({ c }: { c: Followed }) {
  return c.avatar
    ? <img class="wt-avatar" src={c.avatar} alt="" width={40} height={40} loading="lazy" decoding="async" />
    : <span class="wt-avatar" aria-hidden="true">{c.name.slice(0, 1).toUpperCase()}</span>;
}

function Card({ c }: { c: LiveChannel }) {
  return (
    <a class="wt-card" href={`#/watch?channel=${c.login}`}>
      <span class="wt-still">
        {c.still && <img src={c.still} alt="" width={440} height={248} loading="lazy" decoding="async" />}
        <span class="wt-tag wt-tag-l"><span class="wt-dot" aria-hidden="true" /> {t('{n} watching', { n: c.viewers.toLocaleString(LOCALE) })}</span>
        {c.since && <span class="wt-tag wt-tag-r" title={t('Live for {time}', { time: hours(Date.now() - c.since) })}>{hours(Date.now() - c.since)}</span>}
      </span>
      <span class="wt-who">
        <Avatar c={c} />
        <span class="wt-what">
          <strong>{c.name}</strong>
          {c.title && <span class="wt-title" title={c.title}>{c.title}</span>}
          {c.game && <span class="wt-game">{c.game}</span>}
        </span>
      </span>
    </a>
  );
}

/** Nothing to watch, so these open what the channel streams and when. */
function Offline({ channels }: { channels: Followed[] }) {
  const [all, setAll] = useState(false);
  return (
    <section class="section" aria-labelledby="wt-off">
      <h2 class="section-title" id="wt-off">{t('Offline')}<span class="wt-count">{channels.length}</span></h2>
      <div class="wt-off">
        {(all ? channels : channels.slice(0, SOME)).map((c) => (
          <a key={c.login} class="wt-off-row" href={`#/streamer?channel=${c.login}`}><Avatar c={c} /><span>{c.name}</span></a>
        ))}
      </div>
      {channels.length > SOME && (
        <button class="btn btn-quiet wt-all" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {n}', { n: channels.length })}</button>
      )}
    </section>
  );
}

const Ghosts = () => (
  <div class="wt-feed" aria-hidden="true">
    {[0, 1, 2].map((i) => (
      <div key={i} class="wt-card">
        <span class="wt-still ghost" />
        <span class="wt-who"><span class="wt-avatar ghost" /><span class="wt-what"><span class="ghost wt-g1" /><span class="ghost wt-g2" /></span></span>
      </div>
    ))}
  </div>
);
