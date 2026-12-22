// What the channels on Watch live's feed are doing right now: the ones looked up in Streamer stats on this device, and
// the miner's where it shows. One copy is kept for the visit, so coming back from a stream shows the feed at once, and
// it's asked for again every minute the feed is on screen.
import { useEffect, useState } from 'preact/hooks';
import { get, lookedUp } from './streamer';
import { useMinerShown } from './twitch';

export interface OnNow {
  title: string; game: string | null; box: string | null; viewers: number; since: number;
  /** Twitch's latest picture of the stream, 1280×720; it makes any size */
  still: string | null;
  /** when the game on now came on; null when that isn't known */
  gameSince: number | null;
  /** the games before it this stream, newest first */
  before: string[];
}
export interface FeedChannel {
  login: string; name: string; mining: boolean; avatar: string | null; banner: string | null;
  /** the channel's own colour on Twitch */
  color: string | null;
  stream: OnNow | null;
  last: { at: number; title: string; game: string | null } | null;
}

type State = { data: FeedChannel[] | null; error: string | null };
const EVERY = 60_000;
let state: State = { data: null, error: null };
let at = 0;
let asked = '';
let pending: Promise<void> | null = null;
const subs = new Set<(s: State) => void>();
const set = (next: State) => {
  state = next;
  subs.forEach((f) => f(state));
};
const url = () => {
  const mine = lookedUp();
  return '/api/streamers?now=1' + (mine.length ? '&also=' + mine.join(',') : '');
};

export function loadFeed(): Promise<void> {
  const from = url();
  return (pending ??= get<{ channels: FeedChannel[] }>(from).then(
    (r) => {
      at = Date.now();
      asked = from;
      set({ data: r.channels, error: null });
    },
    // what was last known stays on screen, with the reason it may be old
    (e: Error) => set({ data: state.data, error: e.message }),
  ).finally(() => { pending = null; }));
}

/** The feed's channels: live ones first, most watched on top, then the ones live most recently. Null while loading. */
export function useFeed(): State {
  const [s, setS] = useState(state);
  const miner = useMinerShown();
  useEffect(() => {
    subs.add(setS);
    setS(state);
    // a channel looked up since doesn't wait for the minute to pass
    const due = () => { if (!document.hidden && (Date.now() - at >= EVERY || asked !== url())) void loadFeed(); };
    due();
    // checked more often than it's asked for, so a phone waking up doesn't wait another minute
    const timer = setInterval(due, EVERY / 4);
    document.addEventListener('visibilitychange', due);
    addEventListener('online', due);
    return () => {
      subs.delete(setS);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', due);
      removeEventListener('online', due);
    };
  }, []);
  // the miner's channels are its owner's: anyone else sees only the ones they looked up
  const mine = lookedUp();
  const data = s.data?.filter((c) => miner || !c.mining || mine.includes(c.login))
    .sort((a, b) => (b.stream?.viewers ?? -1) - (a.stream?.viewers ?? -1) || (b.last?.at ?? 0) - (a.last?.at ?? 0)) ?? null;
  return { ...s, data: miner === undefined && !data?.length ? null : data };
}
