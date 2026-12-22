// Chat logs (views/ChatLogs.tsx): what one Twitch user wrote in one channel's chat, from server/chatlogs.js, which
// reads the public log archives, the last day of chat, and the channels recorded on this server.
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Emotes } from './emotes';
import { keyOf } from './dates';
import { t } from './i18n';

export interface TwitchUser { login: string; id: string; name: string; logo: string | null; banned: boolean; color: string | null }
export interface Lookup {
  channel: TwitchUser;
  user: TwitchUser;
  /** archives that hold this user in this channel, and which months (YYYY-MM) */
  sources: { host: string; months: string[] }[];
  /** an archive logs the channel but this user asked to be left out */
  optedOut: boolean;
  /** the channel is recorded on this server, since then */
  recorded: { since: number } | null;
  recordedDays: number;
  /** their lines in the last day of the channel's chat */
  lately: number;
  /** every month with something in it, oldest first */
  months: string[];
}
/** One line: when (ms), user id, login, display name, colour, text, kind, and the Twitch emotes in it (name → code, see emotes.ts). */
export interface Line { t: number; i: string; u: string; n: string; c: string; m: string; k: 'msg' | 'me' | 'ban' | 'sub'; e?: Record<string, string> }
export interface Month { month: string; total: number; messages: Line[]; sources: string[] }
/** How many lines each day holds, for the days (YYYY-MM-DD) this UTC month's lines fall on in the viewer's time zone. */
export interface Days { month: string; days: Record<string, number>; total: number; streams?: Stream[] }
/** A stream they wrote in: first line (ms), last line (ms), lines. Time in chat runs from the first to the last. */
export type Stream = [number, number, number];

/** Lines this close together are one stream's (as on the server). */
export const STREAM_GAP = 3 * 3_600_000;

/** Lines' times (ms) as streams, a new one after STREAM_GAP of quiet. */
export function streamsOf(times: number[]): Stream[] {
  const out: Stream[] = [];
  for (const t of [...times].sort((a, b) => a - b)) {
    const s = out.at(-1);
    if (s && t - s[1] < STREAM_GAP) { s[1] = t; s[2]++; } else out.push([t, t, 1]);
  }
  return out;
}

/** Streams from several months as one list: a stream cut in two at a month's edge is one again. */
export function joinStreams(lists: Stream[][]): Stream[] {
  const out: Stream[] = [];
  for (const [a, b, n] of lists.flat().sort((x, y) => x[0] - y[0])) {
    const s = out.at(-1);
    if (s && a - s[1] < STREAM_GAP) { s[1] = Math.max(s[1], b); s[2] += n; } else out.push([a, b, n]);
  }
  return out;
}

/** Time in chat over some streams, in ms. */
export const timeIn = (streams: Stream[]) => streams.reduce((sum, s) => sum + s[1] - s[0], 0);
export interface Found { q: string; year: number; messages: Line[]; more: boolean }
export interface Watched { login: string; id: string; name: string; since: number; days: number; bytes: number; today: number; last: number | null }
export interface WatchList { watched: Watched[]; connected: boolean; admin: boolean; max: number }

const TZ = (() => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
})();

async function call<T>(path: string, method = 'GET'): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, { method, signal: AbortSignal.timeout(90_000) });
  } catch {
    throw new Error(t('Couldn’t reach the server. Check your connection.'));
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || t('Something went wrong on the server.'));
  return body as T;
}

const qs = (o: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString();

/** Kept a couple of minutes (the server keeps this month that long too): going back to a pair, or to a month just read, shows it at once. */
const KEEP_MS = 2 * 60_000;
type Kept<T> = Map<string, { at: number; p: Promise<T> }>;
function kept<T>(cache: Kept<T>, key: string, max: number, work: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.p;
  const p = work();
  cache.delete(key);
  cache.set(key, { at: Date.now(), p });
  p.catch(() => cache.get(key)?.p === p && cache.delete(key));
  while (cache.size > max) cache.delete(cache.keys().next().value!);
  return p;
}
const lookups: Kept<Lookup> = new Map();
// a month can be tens of thousands of lines, so only the last two are kept
const months: Kept<Month> = new Map();

export function lookup(channel: string, user: string, fresh = false) {
  const pair = `${channel}|${user}`;
  if (fresh) {
    for (const cache of [dayCache, months, lookups] as Map<string, unknown>[]) for (const k of cache.keys()) if (k === pair || k.startsWith(`${pair}|`)) cache.delete(k);
  }
  return kept(lookups, pair, 20, () => call<Lookup>(`/api/chatlogs/lookup?${qs({ channel, user, fresh: fresh ? 1 : undefined })}`));
}
export const loadMonth = (channel: string, user: string, month: string) =>
  kept(months, `${channel}|${user}|${month}`, 2, () => call<Month>(`/api/chatlogs/month?${qs({ channel, user, month })}`));
export const search = (channel: string, user: string, year: number, q: string) => call<Found>(`/api/chatlogs/search?${qs({ channel, user, year, q })}`);
export const watchList = () => call<WatchList>('/api/chatlogs/watch');
export const watch = (channel: string) => call<WatchList>(`/api/chatlogs/watch?${qs({ channel })}`, 'POST');
export const unwatch = (channel: string, keep: boolean) => call<WatchList>(`/api/chatlogs/watch/${channel}?${qs({ keep: keep ? 1 : 0 })}`, 'DELETE');

/** A month's days, kept a few minutes: a year switched away from and back to is there at once. */
const dayCache = new Map<string, { at: number; p: Promise<Days> }>();
export function loadDays(channel: string, user: string, month: string): Promise<Days> {
  const key = `${channel}|${user}|${month}`;
  const hit = dayCache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.p;
  const p = call<Days>(`/api/chatlogs/days?${qs({ channel, user, month, tz: TZ })}`);
  dayCache.set(key, { at: Date.now(), p });
  p.catch(() => dayCache.delete(key));
  if (dayCache.size > 400) dayCache.delete(dayCache.keys().next().value!);
  return p;
}

/** A channel's 7TV, BetterTTV and FrankerFaceZ emotes (name → code). The server keeps them an hour, and so does the browser. */
const emoteSets = new Map<string, Promise<Emotes>>();
export function loadEmotes(channelId: string): Promise<Emotes> {
  let p = emoteSets.get(channelId);
  if (!p) {
    p = call<{ emotes: Record<string, string> }>(`/api/chatlogs/emotes?${qs({ channel: channelId })}`).then((r) => new Map(Object.entries(r.emotes)));
    emoteSets.set(channelId, p);
    p.catch(() => emoteSets.delete(channelId));
  }
  return p;
}

export interface YearDays {
  /** each day (YYYY-MM-DD) of the year with how many lines, from the months that have arrived so far */
  days: Record<string, number>;
  total: number;
  /** the streams they wrote in this year, oldest first, each on the day (in this time zone) it began */
  streams: Stream[];
  /** time in chat (ms) each day, by the streams that began on it */
  time: Record<string, number>;
  /** months of the year still being read, as YYYY-MM */
  waiting: Set<string>;
  done: number;
  of: number;
  error: string | null;
}

/** A year in days. Its months are all asked at once, the newest first, and each fills in as it arrives; changing `again` asks once more. */
export function useYearDays(channel: string, user: string, year: number, all: string[], again = 0): YearDays {
  const want = useMemo(() => all.filter((m) => m.startsWith(`${year}-`)).reverse(), [all, year]);
  const key = `${channel}|${user}|${year}|${want.join()}|${again}`;
  const [got, setGot] = useState<{ key: string; by: Record<string, Days>; failed: string[]; error: string | null }>({ key, by: {}, failed: [], error: null });
  useEffect(() => {
    let live = true;
    setGot({ key, by: {}, failed: [], error: null });
    for (const m of want) {
      loadDays(channel, user, m).then(
        (d) => live && setGot((g) => (g.key === key ? { ...g, by: { ...g.by, [m]: d } } : g)),
        (e: Error) => live && setGot((g) => (g.key === key ? { ...g, failed: [...g.failed, m], error: g.error ?? e.message } : g)),
      );
    }
    return () => { live = false; };
  }, [key]);
  return useMemo(() => {
    const here = got.key === key ? got : { by: {} as Record<string, Days>, failed: [] as string[], error: null };
    const out: Record<string, number> = {};
    let total = 0;
    // a month's lines can fall on its neighbour's first or last day in the viewer's time zone, so the days add up
    for (const d of Object.values(here.by)) {
      for (const [k, n] of Object.entries(d.days)) {
        if (!k.startsWith(`${year}-`)) continue;
        out[k] = (out[k] ?? 0) + n;
        total += n;
      }
    }
    const streams = joinStreams(Object.values(here.by).map((d) => d.streams ?? [])).filter((s) => keyOf(new Date(s[0])).startsWith(`${year}-`));
    const time: Record<string, number> = {};
    for (const [a, b] of streams) {
      const k = keyOf(new Date(a));
      time[k] = (time[k] ?? 0) + b - a;
    }
    const waiting = new Set(want.filter((m) => !(m in here.by) && !here.failed.includes(m)));
    return { days: out, total, streams, time, waiting, done: want.length - waiting.size, of: want.length, error: here.error };
  }, [got, key]);
}

export type Got<T> = { data: T | null; error: string | null; loading: boolean };

/** Run `work` whenever `key` changes (null: nothing to load); the last answer stays while the next one loads. */
export function useLoad<T>(key: string | null, work: () => Promise<T>): Got<T> {
  const [got, setGot] = useState<Got<T> & { key: string | null }>({ data: null, error: null, loading: !!key, key: null });
  useEffect(() => {
    if (!key) return setGot({ data: null, error: null, loading: false, key });
    let live = true;
    setGot((g) => ({ ...g, error: null, loading: true }));
    work().then(
      (data) => live && setGot({ data, error: null, loading: false, key }),
      (e: Error) => live && setGot({ data: null, error: e.message, loading: false, key }),
    );
    return () => { live = false; };
  }, [key]);
  return got;
}

/* ---------- recent lookups, on this device ---------- */

const RECENT_KEY = 'mm-chatlogs-recent';
export type Pair = { channel: string; user: string };

export function recentPairs(): Pair[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(v) ? v.filter((p) => p && typeof p.channel === 'string' && typeof p.user === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function rememberPair(p: Pair) {
  const list = [p, ...recentPairs().filter((x) => x.channel !== p.channel || x.user !== p.user)].slice(0, 8);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch {}
  return list;
}

/** A login, link or @name as a Twitch login; '' when it isn't one. */
export function cleanLogin(s: string) {
  const n = s.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.|m\.)?twitch\.tv\//i, '').replace(/[/?#].*$/, '').toLowerCase();
  return /^[a-z0-9_]{2,25}$/.test(n) ? n : '';
}

/** Where a line came from, in words. */
export const sourceName = (s: string) => (s === 'here' ? t('Recorded here') : s === 'lately' ? t('Last 24 hours') : s);
