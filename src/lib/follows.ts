// The Twitch channels you follow and who of them is live, for Watch live's feed. Our server signs in with Twitch and
// asks it (server/follows.js); the browser never sees a token. One copy is kept for the visit, so coming back from a
// stream shows the feed at once, and it's asked for again every minute the feed is on screen.
import { useEffect, useState } from 'preact/hooks';
import { t } from './i18n';

export interface Followed { login: string; name: string; avatar: string | null }
/** A followed channel that's live; `still` is Twitch's latest picture of the stream. */
export interface LiveChannel extends Followed { title: string; game: string; viewers: number; since: number | null; still: string | null }
export interface Follows {
  configured: boolean;  // the server has a Twitch app's keys
  connected: boolean;   // this browser has signed in with Twitch
  expired?: boolean;    // Twitch ended the sign-in
  user?: string;
  live?: LiveChannel[]; // most watched first
  offline?: Followed[]; // the rest, by name
}

type State = { data: Follows | null; error: string | null };
const EVERY = 60_000;
let state: State = { data: null, error: null };
let at = 0;
let pending: Promise<void> | null = null;
const subs = new Set<(s: State) => void>();
const set = (next: State) => {
  state = next;
  subs.forEach((f) => f(state));
};

export function loadFollows(): Promise<void> {
  return (pending ??= fetch('/api/follows', { signal: AbortSignal.timeout(25_000) })
    .then(async (r) => {
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error ? t(body.error) : t('Something went wrong on the server.'));
      at = Date.now();
      set({ data: body as Follows, error: null });
    }, () => { throw new Error(t('Couldn’t reach the server. Check your connection.')); })
    // what was last known stays on screen, with the reason it may be old
    .catch((e: Error) => set({ data: state.data, error: e.message }))
    .finally(() => { pending = null; }));
}

export function useFollows(): State {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    setS(state);
    const due = () => { if (!document.hidden && Date.now() - at >= EVERY) void loadFollows(); };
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
  return s;
}

/** The followed channels that were live when last asked, without asking. */
export const followedLive = () => state.data?.live?.map((c) => c.login) ?? [];

/** Leaves for Twitch's sign-in; comes back to Watch live with ?twitch=connected. */
export const connectTwitch = () => { location.href = '/api/follows/connect?back=' + encodeURIComponent('#/watch'); };
export async function disconnectTwitch() {
  const r = await fetch('/api/follows/disconnect', { method: 'POST' }).catch(() => null);
  if (!r?.ok) throw new Error(t('Couldn’t reach the server. Check your connection.'));
  at = Date.now();
  set({ data: { configured: true, connected: false }, error: null });
}
