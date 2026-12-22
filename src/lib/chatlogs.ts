// Chat logs (views/ChatLogs.tsx): what one Twitch user wrote in one channel's chat, from server/chatlogs.js, which
// reads the public log archives, the last day of chat, and the channels recorded on this server.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Emotes } from './emotes';
import { addDays, diffDays, keyOf } from './dates';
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

/** What someone wrote in a year, or in all of them, from the months that have arrived so far. */
export interface Sum {
  total: number;
  /** days with something in them, and the most of them in a row */
  active: number;
  row: number;
  busiest: string | null;
  /** streams they wrote in, by the day (in this time zone) they began, the time in chat over them (ms), and the longest */
  streams: number;
  time: number;
  longest: Stream | null;
}
export interface ChatHistory {
  /** each day (YYYY-MM-DD) with how many lines, and the time in chat (ms) of the streams that began on it */
  days: Record<string, number>;
  time: Record<string, number>;
  /** each month (YYYY-MM) with how many lines */
  months: Record<string, number>;
  years: Map<number, Sum>;
  all: Sum;
}

const nothing = (): Sum => ({ total: 0, active: 0, row: 0, busiest: null, streams: 0, time: 0, longest: null });

/** Some months' days as one history. A month's lines can fall on its neighbour's first or last day in the viewer's time zone, so the days add up. */
export function historyOf(got: Days[]): ChatHistory {
  const days: Record<string, number> = {}, time: Record<string, number> = {}, months: Record<string, number> = {};
  const years = new Map<number, Sum>(), all = nothing();
  const sums = (k: string) => {
    const y = Number(k.slice(0, 4));
    if (!years.has(y)) years.set(y, nothing());
    return [years.get(y)!, all];
  };
  for (const d of got) for (const [k, n] of Object.entries(d.days)) if (n > 0) days[k] = (days[k] ?? 0) + n;
  let run = 0, before = '';
  for (const k of Object.keys(days).sort()) {
    const n = days[k];
    run = before && addDays(before, 1) === k ? run + 1 : 1;
    before = k;
    months[k.slice(0, 7)] = (months[k.slice(0, 7)] ?? 0) + n;
    for (const s of sums(k)) {
      s.total += n;
      s.active++;
      // a year's own run starts on its 1 January at the earliest
      s.row = Math.max(s.row, s === all ? run : Math.min(run, dayOfYear(k)));
      if (!s.busiest || n > days[s.busiest]) s.busiest = k;
    }
  }
  for (const x of joinStreams(got.map((d) => d.streams ?? []))) {
    const k = keyOf(new Date(x[0]));
    time[k] = (time[k] ?? 0) + x[1] - x[0];
    for (const s of sums(k)) {
      s.streams++;
      s.time += x[1] - x[0];
      if (!s.longest || x[1] - x[0] > s.longest[1] - s.longest[0]) s.longest = x;
    }
  }
  return { days, time, months, years, all };
}
const dayOfYear = (k: string) => diffDays(`${k.slice(0, 4)}-01-01`, k) + 1;

/** Where the shades change, by the values' own spread: about a third get the palest and only the top few the full colour, so a busy day stands out. */
export function shadesOf(values: number[]): number[] {
  const v = values.filter((n) => n > 0).sort((a, b) => a - b);
  return v.length ? [0.3, 0.6, 0.8, 0.93].map((q) => v[Math.min(v.length - 1, Math.floor(q * v.length))]) : [1, 1, 1, 1];
}
/** 0 (nothing) … 5 (most). */
export const shadeOf = (n: number, cuts: number[]) => (n <= 0 ? 0 : 1 + cuts.filter((c) => n > c).length);

export interface Reading extends ChatHistory {
  /** months still being read, as YYYY-MM */
  waiting: Set<string>;
  done: number;
  of: number;
  error: string | null;
}

/** Months read at once: a year's worth. */
const AT_ONCE = 12;

/**
 * Every month of a lookup in days: the year being looked at first, then the rest from the newest, a year's worth at a
 * time, each filling in as it arrives. A new lookup of the same pair (Look again), or changing `again`, reads them once
 * more with what's already here still showing.
 */
export function useChatHistory(look: Lookup, year: number, again = 0): Reading {
  const [got, setGot] = useState<{ by: Record<string, Days>; failed: string[]; error: string | null }>({ by: {}, failed: [], error: null });
  const first = useRef(year);
  first.current = year;
  useEffect(() => {
    let live = true;
    const left = [...look.months].reverse();
    setGot((g) => (g.error ? { ...g, failed: [], error: null } : g));
    const next = () => {
      if (!live || !left.length) return;
      const [m] = left.splice(Math.max(0, left.findIndex((x) => x.startsWith(`${first.current}-`))), 1);
      loadDays(look.channel.login, look.user.login, m).then(
        (d) => live && setGot((g) => ({ ...g, by: { ...g.by, [m]: d } })),
        (e: Error) => live && setGot((g) => ({ ...g, failed: [...g.failed, m], error: g.error ?? e.message })),
      ).then(next);
    };
    for (let i = 0; i < AT_ONCE; i++) next();
    return () => { live = false; };
  }, [look, again]);
  return useMemo(() => {
    const waiting = new Set(look.months.filter((m) => !(m in got.by) && !got.failed.includes(m)));
    return { ...historyOf(Object.values(got.by)), waiting, done: look.months.length - waiting.size, of: look.months.length, error: got.error };
  }, [got, look]);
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
