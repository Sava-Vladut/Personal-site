import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  listPlaylistItems, listPlaylists, nowPlaying, resolveSpotify, searchSpotify, spotifyStatus, type NowPlaying, type Playlist, type SpotifyStatus,
} from '../lib/spotify';
import type { Music } from '../lib/store';
import { ConnectSetup } from './ConnectSetup';
import { Icon } from './icons';
import { isTape, MusicEmbed, MusicThing, musicSub } from './music';
import { LoadError } from './LoadError';
import { SearchField } from './SearchField';
import { Sheet } from './Sheet';
import { count, rich, t } from '../lib/i18n';

type Tab = 'now' | 'search' | 'playlists';
const isLink = (q: string) => /^\s*(https?:\/\/|spotify:|(open\.)?spotify\.(com|link|app\.link)\/)/i.test(q);
const same = (a: Music, b: Music) => a.kind === b.kind && a.id === b.id;

/** One song/album/playlist row: the record or cassette it comes on, title, artists. Picked, the record slides out and spins. */
export function MusicRow({ m, pressed, onClick, end }: { m: Music; pressed?: boolean; onClick: () => void; end?: ComponentChildren }) {
  return (
    <button class={`track${isTape(m) ? ' is-tape' : ''}`} aria-pressed={pressed} onClick={onClick}>
      <span class="track-thing"><MusicThing m={m} size={46} /></span>
      <span class="track-main">
        <span class="track-title">{m.title}</span>
        <span class="track-sub">{musicSub(m)}</span>
      </span>
      <span class="track-end">{end}</span>
    </button>
  );
}

export function SpotifySheet({ open, onClose, onAdd, onConnect, addLabel = (n) => (n === 1 ? t('Add to note') : t('Add {n} to note', { n })), whole }: {
  open: boolean;
  onClose: () => void;
  onAdd: (m: Music[]) => void;
  onConnect: () => void;
  addLabel?: (n: number) => string;
  /** an opened playlist offers to add every song on it at once */
  whole?: boolean;
}) {
  const [tab, setTab] = useState<Tab>('now');
  const [status, setStatus] = useState<SpotifyStatus | null>(null);
  const [selected, setSelected] = useState<Music[]>([]);
  const [setup, setSetup] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelected([]);
    let active = true;
    spotifyStatus().then((next) => { if (active) setStatus(next); });
    return () => { active = false; };
  }, [open]);

  const toggle = (m: Music) => setSelected((s) => (s.some((x) => same(x, m)) ? s.filter((x) => !same(x, m)) : [...s, m]));
  const isSel = (m: Music) => selected.some((x) => same(x, m));
  const add = (m: Music[]) => {
    onAdd(m);
    onClose();
  };
  const row = (m: Music) => (
    <MusicRow m={m} pressed={isSel(m)} onClick={() => toggle(m)} end={<span class="track-check"><Icon name="check" size={14} stroke={2.5} /></span>} />
  );
  const gate = status && !status.connected ? <Gate status={status} onConnect={onConnect} onSetup={() => setSetup(true)} /> : null;

  return (
    <>
    <Sheet
      open={open}
      onClose={onClose}
      tall
      title={<span class="row gap-s"><Icon name="brand-spotify" /> Spotify</span>}
      label={t('Add music from Spotify')}
      footer={
        selected.length ? (
          <>
            <span class="foot-note">{t('{n} selected', { n: selected.length })}</span>
            <button class="btn btn-primary" onClick={() => add(selected)}>{addLabel(selected.length)}</button>
          </>
        ) : undefined
      }
    >
      <div class="seg" role="tablist">
        <button role="tab" aria-selected={tab === 'now'} onClick={() => setTab('now')}>{t('Listening')}</button>
        <button role="tab" aria-selected={tab === 'search'} onClick={() => setTab('search')}>{t('Search')}</button>
        <button role="tab" aria-selected={tab === 'playlists'} onClick={() => setTab('playlists')}>{t('Playlists')}</button>
      </div>
      {status?.error && <p class="error fade-arrive-soft">{status.error}</p>}
      {!status ? (
        <p class="hint loading-note">{t('Checking Spotify…')}</p>
      ) : gate ? (
        <>
          {gate}
          <LinkTab onAdd={(m) => add([m])} label={addLabel(1)} />
        </>
      ) : (
        <>
          <div class="fade-arrive-soft" hidden={tab !== 'now'}><NowTab row={row} active={tab === 'now'} onConnect={onConnect} /></div>
          <div class="fade-arrive-soft" hidden={tab !== 'search'}><SearchTab row={row} /></div>
          <div class="fade-arrive-soft" hidden={tab !== 'playlists'}><PlaylistsTab row={row} onAddAll={whole ? add : undefined} /></div>
        </>
      )}
      <p class="attribution"><Icon name="brand-spotify" size={14} /> {t('Music and artwork from Spotify')}</p>
    </Sheet>
    {/* beside the sheet, not in it: the sheet's frosted glass would become the setup sheet's screen */}
    <ConnectSetup redirect={status?.redirect} open={setup} onClose={() => setSetup(false)} />
    </>
  );
}

function Gate({ status, onConnect, onSetup }: { status: SpotifyStatus; onConnect: () => void; onSetup: () => void }) {
  if (status.offline)
    return <p class="empty-note fade-arrive-soft">{rich('Search and playlists need the app’s server. Start it with {start}, or paste a Spotify link instead.', { start: <code>npm start</code> })}</p>;
  return (
    <div class="empty-note center fade-arrive-soft">
      <p>{t('Log in with Spotify to search music and pick songs from your playlists.')}</p>
      <button class="btn btn-primary" onClick={status.configured ? onConnect : onSetup}><Icon name="brand-spotify" size={18} /> {t('Log in with Spotify')}</button>
      {!status.configured && <p>{t('Pasting a song link works without logging in.')}</p>}
    </div>
  );
}

/** Loads pages of results and appends "Load more". */
function usePaged<T>() {
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const req = useRef(0);
  const again = useRef(() => {}); // asks once more for what failed
  useEffect(() => () => { req.current++; }, []);
  const load = async (fetchPage: (offset?: number) => Promise<{ items: T[]; next?: number }>, more = false) => {
    const n = ++req.current;
    again.current = () => void load(fetchPage, more);
    setBusy(true);
    setError('');
    if (!more) {
      setItems([]);
      setNext(undefined);
    }
    try {
      const page = await fetchPage(more ? next : undefined);
      if (n !== req.current) return; // a newer search replaced this one
      setItems((x) => (more ? [...x, ...page.items] : page.items));
      setNext(page.next);
    } catch (e) {
      if (n === req.current) setError((e as Error).message);
    }
    if (n === req.current) setBusy(false);
  };
  const reset = () => {
    req.current++;
    setItems([]);
    setNext(undefined);
    setBusy(false);
    setError('');
  };
  const cancel = () => { req.current++; };
  return { items, next, busy, error, load, reset, cancel, retry: () => again.current() };
}

function SearchTab({ row }: { row: (m: Music) => preact.JSX.Element }) {
  const [q, setQ] = useState('');
  const res = usePaged<Music>();
  const fetchPage = (offset?: number) => (isLink(q) ? resolveSpotify(q).then((m) => ({ items: [m] })) : searchSpotify(q, offset));

  useEffect(() => {
    res.reset();
    if (!q.trim()) return;
    const timer = setTimeout(() => res.load(fetchPage), 350);
    return () => {
      clearTimeout(timer);
      res.cancel();
    };
  }, [q]);

  return (
    <div class="stack">
      <SearchField value={q} onInput={setQ} label={t('Search Spotify')} placeholder={t('Songs, artists, or paste a link')} autoFocus />
      <div class="tracks fade-rows">{res.items.map(row)}</div>
      {res.busy && <p class="hint center fade-arrive-soft">{t('Searching…')}</p>}
      {res.error && <LoadError text={res.error} onRetry={res.retry} />}
      {!res.busy && !res.error && res.next !== undefined && <button class="btn btn-quiet block fade-arrive-soft" onClick={() => res.load(fetchPage, true)}>{t('More results')}</button>}
      {!res.busy && !res.error && q.trim() && !res.items.length && <p class="hint center fade-arrive-soft">{t('No songs found.')}</p>}
      {res.items.length === 1 && isLink(q) && res.items[0].kind !== 'track' && <div class="fade-arrive-soft"><MusicEmbed m={res.items[0]} /></div>}
      {!q.trim() && <p class="hint center fade-arrive-soft">{t('Find the song that goes with this moment.')}</p>}
    </div>
  );
}

function NowTab({ row, active, onConnect }: { row: (m: Music) => preact.JSX.Element; active: boolean; onConnect: () => void }) {
  const [now, setNow] = useState<NowPlaying | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const req = useRef(0);
  const refresh = async () => {
    const n = ++req.current;
    setBusy(true);
    setError('');
    try {
      const next = await nowPlaying();
      if (n === req.current) setNow(next);
    } catch (e) {
      if (n === req.current) setError((e as Error).message);
    }
    if (n === req.current) setBusy(false);
  };
  // Refresh on showing the tab, and every 20 seconds while it's open, so a new song shows up.
  useEffect(() => {
    if (!active) return;
    refresh();
    const timer = setInterval(refresh, 20_000);
    return () => {
      clearInterval(timer);
      req.current++;
      setBusy(false);
    };
  }, [active]);

  if (now?.reconnect)
    return (
      <div class="empty-note center fade-arrive-soft">
        <p>{t('Log in with Spotify again to see what you’re listening to.')}</p>
        <button class="btn btn-primary" onClick={onConnect}><Icon name="brand-spotify" size={18} /> {t('Log in again')}</button>
      </div>
    );

  return (
    <div class="stack">
      <div class="row now-head">
        <span class="section-label">{now?.current ? (now.playing ? t('Playing now') : t('Paused')) : t('Now')}</span>
        <button class="icon-btn" onClick={refresh} disabled={busy} aria-label={t('Refresh')}><Icon name="refresh" size={18} /></button>
      </div>
      {now?.current ? (
        <div class="tracks fade-rows">{row(now.current)}</div>
      ) : now ? (
        <p class="hint fade-arrive">{t('Nothing playing right now. Play something in Spotify and it’ll show up here.')}</p>
      ) : null}
      {!now && busy && <p class="hint center loading-note">{t('Loading…')}</p>}
      {error && <LoadError text={error} onRetry={refresh} />}
      {!!now?.recent.length && (
        <>
          <span class="section-label fade-arrive-soft">{t('Recently played')}</span>
          <div class="tracks fade-rows">{now.recent.map(row)}</div>
        </>
      )}
    </div>
  );
}

function PlaylistsTab({ row, onAddAll }: { row: (m: Music) => preact.JSX.Element; onAddAll?: (m: Music[]) => void }) {
  const [open, setOpen] = useState<Playlist | null>(null);
  const lists = usePaged<Playlist>();
  const songs = usePaged<Music>();
  const [all, setAll] = useState<{ got: number; error?: string } | null>(null);
  const allReq = useRef(0);
  useEffect(() => () => { allReq.current++; }, []);
  useEffect(() => { allReq.current++; setAll(null); }, [open?.id]);

  /** Every song on the open playlist, page by page, then adds them all. */
  const addAll = async () => {
    if (!open || !onAddAll) return;
    const n = ++allReq.current;
    const got: Music[] = [];
    setAll({ got: 0 });
    try {
      for (let offset: number | undefined = 0; offset !== undefined; ) {
        const page: { items: Music[]; next?: number } = await listPlaylistItems(open.id, offset || undefined);
        if (n !== allReq.current) return;
        got.push(...page.items);
        setAll({ got: got.length });
        offset = page.items.length ? page.next : undefined;
      }
    } catch (e) {
      if (n === allReq.current) setAll({ got: got.length, error: (e as Error).message });
      return;
    }
    if (got.length) onAddAll(got);
    else setAll({ got: 0, error: t('This playlist is empty.') });
  };

  useEffect(() => {
    lists.load(listPlaylists);
  }, []);
  useEffect(() => {
    if (open) songs.load((o) => listPlaylistItems(open.id, o));
    else songs.reset();
  }, [open?.id]);

  if (open)
    return (
      <div class="stack fade-arrive-soft" key="songs">
        <button class="back-link" onClick={() => setOpen(null)}><Icon name="chevron-left" size={18} /> {open.name}</button>
        {onAddAll && open.count > 0 && (
          <button class="btn btn-primary block" onClick={addAll} disabled={!!all && !all.error}>
            <Icon name="playlist" size={18} />{' '}
            {all && !all.error ? t('Getting the songs… {got} of {n}', { got: all.got, n: open.count }) : t('Add all {n} songs', { n: open.count })}
          </button>
        )}
        {all?.error && <p class="error fade-arrive-soft">{all.error}</p>}
        <div class="tracks fade-rows">{songs.items.map(row)}</div>
        {songs.busy && <p class="hint center loading-note">{t('Loading…')}</p>}
        {songs.error && <LoadError text={songs.error} onRetry={songs.retry} />}
        {!songs.busy && !songs.error && songs.next !== undefined && <button class="btn btn-quiet block fade-arrive-soft" onClick={() => songs.load((o) => listPlaylistItems(open.id, o), true)}>{t('Load more')}</button>}
        {!songs.busy && !songs.error && !songs.items.length && <p class="hint center fade-arrive-soft">{t('This playlist is empty.')}</p>}
      </div>
    );

  return (
    <div class="stack" key="lists">
      <div class="board-grid fade-rows">
        {lists.items.map((p) => (
          <button class="board" onClick={() => setOpen(p)}>
            <span class="board-cover">{p.cover ? <img src={p.cover} alt="" loading="lazy" referrerpolicy="no-referrer" /> : <Icon name="playlist" size={22} />}</span>
            <span class="board-name">{p.name}</span>
            <span class="board-count">{count(p.count, 'song', 'songs')}</span>
          </button>
        ))}
      </div>
      {lists.busy && <p class="hint center loading-note">{t('Loading…')}</p>}
      {lists.error && <LoadError text={lists.error} onRetry={lists.retry} />}
      {!lists.busy && !lists.error && lists.next !== undefined && <button class="btn btn-quiet block fade-arrive-soft" onClick={() => lists.load(listPlaylists, true)}>{t('Load more')}</button>}
      {!lists.busy && !lists.error && !lists.items.length && lists.next === undefined && (
        <p class="hint center fade-arrive-soft">{t('No playlists of your own yet. Spotify only lets apps open playlists you made or collaborate on.')}</p>
      )}
    </div>
  );
}

function LinkTab({ onAdd, label }: { onAdd: (m: Music) => void; label: string }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Music | null>(null);
  const req = useRef(0);
  useEffect(() => () => { req.current++; }, []);
  const changeUrl = (value: string) => {
    req.current++;
    setUrl(value);
    setPreview(null);
    setBusy(false);
    setError('');
  };

  const fetchLink = async (e?: Event) => {
    e?.preventDefault();
    if (!url.trim()) return;
    const n = ++req.current;
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      const next = await resolveSpotify(url);
      if (n === req.current) setPreview(next);
    } catch (err) {
      if (n === req.current) setError((err as Error).message);
    }
    if (n === req.current) setBusy(false);
  };
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) changeUrl(text.trim());
    } catch {}
  };

  return (
    <form class="stack" onSubmit={fetchLink}>
      <p class="hint">{rich('Or, without logging in: in Spotify, tap {share} on a song, album or playlist, then paste it here.', { share: <b>{t('Share → Copy link')}</b> })}</p>
      <div class="row gap-s">
        <input
          class="input grow"
          type="url"
          inputMode="url"
          placeholder="open.spotify.com/track/…"
          value={url}
          onInput={(e) => changeUrl(e.currentTarget.value)}
          aria-label={t('Spotify link')}
        />
        {'clipboard' in navigator && !url && <button type="button" class="btn btn-quiet" onClick={paste}>{t('Paste')}</button>}
      </div>
      <button class="btn btn-primary block" disabled={busy || !url.trim()}>{busy ? t('Finding it…') : t('Get music')}</button>
      {error && <p class="error fade-arrive-soft">{error}</p>}
      {preview && (
        <div class="stack fade-arrive-soft">
          <MusicEmbed m={preview} />
          <button type="button" class="btn btn-primary block" onClick={() => onAdd(preview)}>{label}</button>
        </div>
      )}
    </form>
  );
}
