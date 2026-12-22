import { useEffect, useState } from 'preact/hooks';
import { signedInHere } from './auth';
import { LOCALE, t } from './i18n';
import { recall, remember } from './lastLogin';
import { retry } from './retry';

// Talks to our own server (server/index.js), which holds the GitHub client secret and
// keeps the access token in an encrypted, http-only cookie. The browser never sees either.
export interface GithubStatus {
  configured: boolean;       // server has GITHUB_CLIENT_ID / SECRET
  connected: boolean;        // this browser has signed in to GitHub
  user?: { name: string };
  public?: number;           // public repos
  private?: number;          // private repos (only when GitHub lets us see them)
  privateVisible?: boolean;
  canClone?: boolean;        // the site's owner, signed in as admin: can clone repos onto the server
  owner?: boolean;           // the GitHub connected here is the site's owner's: game statistics open
  expired?: boolean;         // GitHub ended this browser's login (its token is gone): relogin() logs in again
  error?: string;
  offline?: boolean;
}

/** Leaves for GitHub's sign-in; comes back to `back` (one of the app's pages) with ?github=connected. */
export const connectGithub = (back = '#/settings') => {
  location.href = '/api/github/connect?back=' + encodeURIComponent(back);
};

// GitHub doesn't show its page again for an app you've already allowed, so logging in again is a quick hop there
// and back. It's tried at most every half hour, so a login GitHub keeps refusing never bounces you back and forth.
const RELOGIN = 'mm-gh-relogin';
/** GitHub ended this browser's login: logs in again by itself, coming back to `back`. True when it's on its way. */
export function relogin(s: GithubStatus, back: string) {
  if (!s.expired) return false;
  try {
    if (Date.now() - Number(localStorage.getItem(RELOGIN)) < 30 * 60_000) return false;
    localStorage.setItem(RELOGIN, String(Date.now()));
  } catch {
    return false;
  }
  connectGithub(back);
  return true;
}
export const disconnectGithub = () => {
  lastStatus = null;
  return fetch('/api/github/disconnect', { method: 'POST' });
};

/* ---------- repos ---------- */

/** A repo as GitHub describes it (server/index.js trims it down). */
export interface GhRepo {
  id: number;
  name: string;
  owner: string;
  description: string;
  language: string;
  private: boolean;
  fork: boolean;
  archived: boolean;
  stars: number;
  pushed: string;     // ISO time of the last push
  branch: string;     // the default branch
  url: string;
}
export interface GhCommit { sha: string; message: string; author: string; date: string; url: string }

// Every request here only reads, so one that couldn't get through is safely tried again.
const get = <T>(path: string) => retry(() => once<T>(path));

async function once<T>(path: string, method = 'GET'): Promise<T> {
  let res: Response;
  try {
    // a little past the server's own 15 s deadline on GitHub, so its answer comes first; a stalled connection would spin forever
    res = await fetch('/api/github' + path, { method, credentials: 'same-origin', signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    // 504, like the server's own timeout, so it isn't tried again after such a long wait
    if ((e as Error)?.name === 'TimeoutError') throw Object.assign(new Error(t('GitHub took too long to respond. Try again.')), { status: 504 });
    throw new Error(t('Can’t reach the server. GitHub needs the app’s server running (npm start).'));
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error ? t(body.error) : t('GitHub request failed ({status})', { status: res.status })), { status: res.status });
  return body as T;
}

// Settings, Repos and a repo's page each ask whether you're logged in, one after another as you go through them: one
// answer serves them all for a minute. Only a clear one is kept (not offline, a hiccup or an ended login), and signing
// in or out of the site (which decides canClone) or disconnecting asks again.
const STATUS_FRESH = 60_000;
let lastStatus: { at: number; admin: boolean; p: Promise<GithubStatus> } | null = null;

export const githubStatus = (): Promise<GithubStatus> => {
  const admin = signedInHere();
  if (lastStatus && lastStatus.admin === admin && Date.now() - lastStatus.at < STATUS_FRESH) return lastStatus.p;
  const entry = { at: Date.now(), admin, p: null as unknown as Promise<GithubStatus> };
  const drop = () => { if (lastStatus === entry) lastStatus = null; };
  entry.p = get<GithubStatus>('/status').then(
    (s) => {
      if (s.error || s.expired) drop();
      return remember('github', s);
    },
    () => {
      drop();
      return recall('github', { configured: false, connected: false, offline: true } as GithubStatus);
    },
  );
  lastStatus = entry;
  return entry.p;
};

export const repoFullName = (r: Pick<GhRepo, 'owner' | 'name'>) => `${r.owner}/${r.name}`;
export const getGhRepo = (id: number | string) => get<GhRepo>(`/repos/${id}`);
export const listCommits = (id: number | string, page = 1) => get<{ items: GhCommit[]; next?: number }>(`/repos/${id}/commits?page=${page}`);

/** A clone onto the server (server/clone.js), as it's going. */
export interface CloneJob { id: number; name: string; path: string; state: 'running' | 'done' | 'failed'; error?: string; startedAt: number; endedAt?: number }
/** Starting a clone changes the server, so it's sent once and never retried. */
export const cloneRepo = (id: number | string) => once<CloneJob>(`/repos/${id}/clone`, 'POST');
export const listClones = () => get<{ items: CloneJob[] }>('/clones');
const readmes = new Map<string, Promise<{ text: string | null }>>();
/** The first lines of the READMEs the list has shown, by repo: coming back, each row is as tall as it was left. */
export const excerpts = new Map<string, string>();
export const getReadme = (id: number | string) => {
  const key = String(id);
  let request = readmes.get(key);
  if (!request) {
    request = get<{ text: string | null }>(`/repos/${id}/readme`).catch((error) => {
      if (readmes.get(key) === request) readmes.delete(key);
      throw error;
    });
    if (readmes.size >= 100) readmes.delete(readmes.keys().next().value!);
    readmes.set(key, request);
  }
  return request;
};

// Your repos are listed once per visit and kept in memory (never on disk): going into a repo and back is instant.
let cached: { items: GhRepo[]; at: number } | null = null;
let inflight: Promise<GhRepo[]> | null = null;
const FRESH = 5 * 60_000;

/** The repo list's cache lives only as long as the page: disconnecting forgets it. */
export const forgetRepos = () => { cached = null; readmes.clear(); excerpts.clear(); };
/** The list as it was last read this visit, to draw at once on coming back to it. */
export const cachedRepos = () => cached?.items ?? null;

export const listGhRepos = (force = false): Promise<GhRepo[]> => {
  if (!force && cached && Date.now() - cached.at < FRESH) return Promise.resolve(cached.items);
  inflight ??= get<{ items: GhRepo[] }>('/repos')
    .then(({ items }) => (cached = { items, at: Date.now() }).items)
    .finally(() => { inflight = null; });
  return inflight;
};
/** What's known of a repo without asking: it was in the list this visit. */
export const cachedRepo = (id: number | string) => cached?.items.find((r) => String(r.id) === String(id)) ?? null;

const relative = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto', style: 'short' });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31_557_600], ['month', 2_629_800], ['week', 604_800], ['day', 86_400], ['hour', 3600], ['minute', 60]];
/** "3 days ago" for a time GitHub gave. */
export function ago(iso: string) {
  const ms = Date.parse(iso);
  if (!ms) return '';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  for (const [unit, size] of UNITS) if (s >= size) return relative.format(-Math.floor(s / size), unit);
  return t('just now');
}

export type Loaded<T> = { data: T | null; error: string | null; status?: number; loading: boolean };

/** Runs a request when `key` changes, giving back the latest answer. */
export function useLoad<T>(load: () => Promise<T>, key: unknown, initial: T | null = null): Loaded<T> & { reload: () => void } {
  const [state, setState] = useState<Loaded<T>>({ data: initial, error: null, loading: true });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, error: null, status: undefined, loading: true }));
    load().then(
      (data) => live && setState({ data, error: null, loading: false }),
      (e: Error & { status?: number }) => live && setState((s) => ({ ...s, error: e.message, status: e.status, loading: false })),
    );
    return () => { live = false; };
  }, [key, again]);
  return { ...state, reload: () => setAgain((n) => n + 1) };
}

/** Whether the GitHub connected here is the site's owner's (undefined while it's asked): it opens game statistics. */
let ownerKnown: boolean | undefined;
export function useGithubOwner(): boolean | undefined {
  const [owner, setOwner] = useState(ownerKnown);
  useEffect(() => {
    let alive = true;
    void githubStatus().then((s) => {
      ownerKnown = !!(s.connected && s.owner);
      if (alive) setOwner(ownerKnown);
    });
    return () => void (alive = false);
  }, []);
  return owner;
}
