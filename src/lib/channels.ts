// The Twitch channels this device knows by name: the ones watched on Watch live, looked up in Streamer stats and read
// in Chat logs. Each page keeps its own list; all three offer the names of every one of them while a channel is typed.
import { recentPairs } from './chatlogs';
import { lookedUp } from './streamer';

const WATCHED = 'mm-watch-recent';

/** The channels watched here lately, newest first. */
export function watched(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(WATCHED) ?? '[]');
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function rememberWatched(login: string) {
  const next = [login, ...watched().filter((s) => s !== login)].slice(0, 8);
  try { localStorage.setItem(WATCHED, JSON.stringify(next)); } catch {}
  return next;
}

export const knownChannels = () => [...new Set([...watched(), ...lookedUp(), ...recentPairs().map((p) => p.channel)])];
