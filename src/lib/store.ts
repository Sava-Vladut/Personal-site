import { useEffect, useState } from 'preact/hooks';
import { db } from './db';
import { combineDeleted } from './deletions';
import { dropImageLinks, plainText } from './body';
import { isDateKey, todayKey } from './dates';
import { EMOTION } from '../data/emotions';
import { PHOTO_ID, clearPhotos, exportPhotos, importPhotos, prunePhotos, type Photo } from './photos';
import { normalizeMyMove, normalizeRoutine, normalizeWeighIn, normalizeWorkout, type MyMove, type Routine, type WeighIn, type Workout } from './fitness';

/** An image from the web: found through Openverse, or saved from Pinterest by older versions. */
export interface WebImage {
  url: string;
  thumb?: string;
  w?: number;
  h?: number;
  link?: string;     // the page it came from
  title?: string;
  credit?: string;   // creator and license
}

/** A Spotify song, album, playlist or podcast attached to a note — a reference, played through Spotify's embed. */
export interface Music {
  kind: 'track' | 'album' | 'playlist' | 'episode' | 'show' | 'artist';
  id: string;
  title: string;
  sub?: string;      // artists, show or owner
  image?: string;
  link: string;      // https://open.spotify.com/<kind>/<id>
  album?: string;    // a song's album
  ms?: number;       // a song's length
}
const MUSIC_KINDS = ['track', 'album', 'playlist', 'episode', 'show', 'artist'];

/** The picture a note is shown with: faintly behind its card in the journal, and at the top of the note. */
export type Cover = ({ photo: Photo } | { image: WebImage }) & { crop?: Crop };

/**
 * How a cover sits in its box: the picture's point (0–1 across and down) that stays at the same place in the box,
 * and how far it's zoomed in (1 = just fills the box). Works for any box shape, so one crop fits every place it's shown.
 */
export interface Crop { x: number; y: number; zoom: number }
export const MAX_ZOOM = 4;

/** Where you were: rounded to about 100 m, with a short name like "Centru, Cluj-Napoca" ('' until it's looked up). */
export interface Place { lat: number; lon: number; name: string }

/** The weather on an entry's day, from Open-Meteo. */
export interface Weather {
  day: string;              // the day it describes; an entry moved to another day waits for that day's weather
  code: number;             // WMO weather code
  temp: number;             // °C at the time, or the day's high
  daylight: number;         // hours between sunrise and sunset
  dark?: boolean;           // whether it was dark out at the time, when that's known
}

/** Details of a note that stay private unless chosen, note by note, for its public page. */
export type SharePart = 'feelings' | 'people' | 'place' | 'weather' | 'music';
export const SHARE_PARTS: SharePart[] = ['feelings', 'people', 'place', 'weather', 'music'];

/** A note that's been made public: the secret part of its link, a fingerprint of what the public copy holds, and which details it shows. */
export interface Share { token: string; hash: string; parts?: SharePart[] }

export interface Entry {
  id: string;
  kind: 'note' | 'checkin';
  title: string;
  icon: string | null;      // 't:mood-happy' (Tabler) or 'e:pensive-face' (Fluent emoji)
  text: string;
  emotions: string[];       // emotion ids at any depth, first one is the main feeling
  intensity: number;        // 1–5
  date: string;             // 'YYYY-MM-DD'
  dateEnd: string | null;   // set when the note covers a range
  time: number;             // when it happened (ms) — drives time-of-day stats
  images: WebImage[];
  photos: Photo[];          // from the device's gallery, stored locally (see photos.ts)
  music: Music[];
  people: string[];         // ids of the people it's about or who were there
  cover: Cover | null;
  pinned: boolean;          // kept at the top of the journal
  highlighted: boolean;     // glows on the journal, in a little sky of its own
  recap?: number;           // a year's recap (lib/recap.ts): the big note at the top that every thread runs into
  share: Share | null;      // set while the note is public: its link and what was published (see share.ts)
  place: Place | null;
  weather: Weather | null;
  created: number;
  updated: number;
}

/** Someone in your life: what you write about them and how they make you feel. */
export interface Person {
  id: string;
  name: string;
  icon: string | null;      // same ids as a note's icon
  relation: string;         // 'Friend', 'Mum', 'Coworker'…
  text: string;             // what you write about them
  emotions: string[];       // how they make you feel, first one is the main feeling
  dates: KeyDate[];         // birthdays, anniversaries…
  theme: Music | null;      // the song that is theirs, at the top of their page
  created: number;
  updated: number;
}
export const MAX_PERSON_EMOTIONS = 5;
export const MAX_KEY_DATES = 8;

export type KeyDateKind = 'birthday' | 'anniversary' | 'other';
/** A day in someone's year: their birthday, an anniversary, or anything else worth remembering. */
export interface KeyDate {
  id: string;
  kind: KeyDateKind;
  label: string;            // what an 'other' date is called
  md: string;               // 'MM-DD'
  year: number | null;      // when it first happened, if you know: for ages and years together
}

export type BookStatus = 'want' | 'reading' | 'read' | 'dnf';
/** A book on your shelf: found through Open Library (or typed in), rated, and mentioned in notes as [[book:id|Title]]. */
export interface Book {
  id: string;
  title: string;
  authors: string;          // 'Ursula K. Le Guin, …'
  year: number | null;      // first published
  pages: number | null;
  cover: string | null;     // https image
  olid: string | null;      // Open Library work, '/works/OL27448W'
  status: BookStatus;
  rating: number;           // 0 (not rated) to 5
  started: string | null;   // 'YYYY-MM-DD'
  finished: string | null;
  page: number | null;      // how far in, while reading
  text: string;             // your thoughts on it
  emotions: string[];       // how it made you feel, first one is the main feeling
  from: string | null;      // the person you're thinking of
  created: number;
  updated: number;
}
export const BOOK_STATUSES: BookStatus[] = ['reading', 'want', 'read', 'dnf'];

/** A GitHub repo you rate and write about. Its commits and README are read live from GitHub, never kept here. */
export interface Repo {
  id: string;               // 'gh' + GitHub's own number for it, so it stays the same when the repo is renamed or moved
  name: string;             // 'owner/name' as last seen
  description: string;
  language: string;
  private: boolean;
  url: string;              // https://github.com/owner/name
  rating: number;           // 0 (not rated) to 5
  text: string;             // what the work is, what you learned
  emotions: string[];       // how working on it feels, first one is the main feeling
  created: number;
  updated: number;
}
export const repoIdOf = (githubId: number) => 'gh' + githubId;

/** Music you keep: a song, album, playlist or podcast from Spotify, rated and written about like a book. */
export interface Song {
  id: string;
  music: Music;             // what it is on Spotify
  repeat: boolean;          // on repeat lately
  rating: number;           // 0 (not rated) to 5
  text: string;             // what it means to you
  emotions: string[];       // how it makes you feel, first one is the main feeling
  from: string | null;      // the person it brings to mind
  days: string[];           // 'YYYY-MM-DD' days it was your song of the day, oldest first
  added: number | null;     // when it joined the synced Spotify playlist (ms), as Spotify's "Date added" says
  lists: string[];          // the synced Spotify playlists it's on
  created: number;
  updated: number;
}
const MAX_SONG_DAYS = 5000;
/** When a record joined: the playlist's date added, else when it was kept here. */
export const addedAt = (s: Song) => s.added ?? s.created;

/** A stretch of your music: songs picked together and named as an era, with how it felt. */
export interface Period {
  id: string;
  name: string;
  text: string;             // what that time was like
  emotions: string[];       // how it felt, first one is the main feeling
  songs: string[];          // the records in it (Song ids)
  start: number | null;     // the stretch it was picked from on the wave (ms), when it was
  end: number | null;
  created: number;
  updated: number;
}
const MAX_PERIOD_SONGS = 3000;

/* ---------- tiny observable ---------- */

export function observable<T>(initial: T) {
  let value = initial;
  let revision = 0;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    /** Calls `f` after every change, outside of any component. Returns how to stop. */
    sub(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    set(next: T) {
      value = next;
      revision++;
      subs.forEach((f) => f());
    },
    use(): T {
      const renderedRevision = revision;
      const [, force] = useState(0);
      useEffect(() => {
        const f = () => force((n) => n + 1);
        subs.add(f);
        // Updates between render and this effect would otherwise be missed until a later change.
        if (revision !== renderedRevision) f();
        return () => void subs.delete(f);
      }, []);
      return value;
    },
  };
}

/* ---------- entries ---------- */

const byNewest = (a: Entry, b: Entry) =>
  a.date === b.date ? b.time - a.time : a.date < b.date ? 1 : -1;

const entries$ = observable<Entry[]>([]);
const ready$ = observable(false);
export const useEntries = entries$.use;
export const useReady = ready$.use;
export const getEntries = entries$.get;
export const onEntries = entries$.sub;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function blankEntry(kind: Entry['kind'] = 'note'): Entry {
  const now = Date.now();
  return {
    id: uid(), kind, title: '', icon: null, text: '', emotions: [], intensity: 3,
    date: todayKey(), dateEnd: null, time: now, images: [], photos: [], music: [], people: [], cover: null, pinned: false, highlighted: false, share: null, place: null, weather: null,
    created: now, updated: now,
  };
}

/** Every photo a note uses: those in its text and its cover. */
export const photosOf = (e: Entry) => (e.cover && 'photo' in e.cover ? [...e.photos, e.cover.photo] : e.photos);

export const isEmpty = (e: Entry) => !e.title.trim() && !plainText(e.text).trim() && !e.emotions.length && !e.images.length && !e.photos.length && !e.music.length && !e.people.length && !e.cover;

/** Told about every change made on this device (sync uses it to know there's something to send). */
let changeHandler = () => {};
export const onLocalChange = (f: () => void) => void (changeHandler = f);

let persistAsked = false;
const pendingPrevious = new WeakMap<Entry, Entry | undefined>();
const failedWrites = new WeakSet<Entry>();
export async function saveEntry(e: Entry) {
  const revision = clearRevision;
  const previous = entries$.get().find((x) => x.id === e.id);
  const next = { ...e, updated: Math.max(Date.now(), e.updated + 1, (previous?.updated ?? 0) + 1, (deleted[e.id] ?? 0) + 1) };
  // Edits that keep the note's date and time (nearly all of them, while writing) swap it in place: no sort, and every
  // other entry stays the same object, so lists that only redraw what changed don't redraw them.
  if (previous && previous.date === next.date && previous.time === next.time) entries$.set(entries$.get().map((x) => (x === previous ? next : x)));
  else {
    const list = entries$.get().filter((x) => x.id !== e.id);
    list.push(next);
    entries$.set(list.sort(byNewest));
  }
  pendingPrevious.set(next, previous);
  try {
    await db.put(next);
  } catch (error) {
    failedWrites.add(next);
    // Only roll back this edit: a later edit of the same note may already be visible.
    if (entries$.get().find((x) => x.id === e.id) === next) {
      const remaining = entries$.get().filter((x) => x.id !== e.id);
      let restored = previous;
      while (restored && failedWrites.has(restored)) restored = pendingPrevious.get(restored);
      if (restored) remaining.push(restored);
      entries$.set(remaining.sort(byNewest));
    }
    throw error;
  }
  pendingPrevious.delete(next);
  if (revision && revision === clearRevision) freshSinceClear.add(e.id);
  changeHandler();
  if (!persistAsked) {
    persistAsked = true;
    navigator.storage?.persist?.().catch(() => {});
  }
  return next;
}

/**
 * Adds details worked out afterwards (a day's weather) without counting as an edit: `updated` stays, so this can never
 * win over an edit made on another device, and other devices fill in their own copy the same way.
 */
export async function annotateEntries(patches: Map<string, Partial<Entry>>) {
  const changed: Entry[] = [];
  const list = entries$.get().map((e) => {
    const p = patches.get(e.id);
    if (!p) return e;
    const next = { ...e, ...p, updated: e.updated };
    changed.push(next);
    return next;
  });
  if (!changed.length) return;
  entries$.set(list);
  await db.putMany(changed);
}

export async function deleteEntry(id: string) {
  freshSinceClear.delete(id);
  const removed = entries$.get().find((x) => x.id === id);
  entries$.set(entries$.get().filter((x) => x.id !== id));
  await Promise.all([db.del(id), forget([id], Math.max(Date.now(), removed?.updated ?? 0))]);
  freshSinceClear.delete(id);
  changeHandler();
  return removed;
}

/* ---------- collections: people and books ----------
   Each is one list in the database. Saving merges into what's stored (newest edit of each wins), so two tabs
   can't overwrite each other's changes, and the other tabs are told to reload it. */

function collection<T extends { id: string; updated: number }>(key: string, normalizeOne: (raw: any) => T | null, order: (a: T, b: T) => number) {
  const list$ = observable<T[]>([]);
  const normalizeAll = (raw: unknown) => newestById(Array.isArray(raw) ? raw.map(normalizeOne).filter((x): x is T => !!x) : []).sort(order);
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('my-mind-' + key);
  channel?.addEventListener('message', () => {
    Promise.all([db.get(key), db.get<Record<string, number>>('deleted')]).then(([saved, gone]) => {
      list$.set(normalizeAll(saved));
      deleted = combineDeleted(deleted, gone ?? {});
      changeHandler();
    }).catch(() => {}); // A later notification or reload can retry a failed read.
  });
  const write = async (changes: T[], removed: Record<string, number> = {}, clear = false, broadcast = true, fresh = false) => {
    const list = await db.update<T[]>(key, (saved) => {
      const current = new Map((clear ? [] : normalizeAll(saved)).map((x) => [x.id, x]));
      for (const [id, time] of Object.entries(removed)) {
        const item = current.get(id);
        if (item && item.updated <= time) current.delete(id);
      }
      changes.forEach((x) => {
        const next = fresh ? { ...x, updated: Math.max(Date.now(), x.updated + 1, (current.get(x.id)?.updated ?? 0) + 1, (deleted[x.id] ?? 0) + 1) } : x;
        if (!current.has(next.id) || current.get(next.id)!.updated <= next.updated) current.set(next.id, next);
      });
      return [...current.values()].sort(order);
    });
    list$.set(list);
    if (broadcast) channel?.postMessage(null);
    return list;
  };
  const save = async (x: T) => {
    const revision = clearRevision;
    const list = await write([x], {}, false, true, true);
    if (revision && revision === clearRevision) freshSinceClear.add(x.id);
    changeHandler();
    return list.find((item) => item.id === x.id)!;
  };
  /** Saves many at once, in one write (a whole playlist kept in one go). */
  const saveMany = async (xs: T[]) => {
    if (!xs.length) return;
    const revision = clearRevision;
    await write(xs, {}, false, true, true);
    if (revision && revision === clearRevision) xs.forEach((x) => freshSinceClear.add(x.id));
    changeHandler();
  };
  const remove = async (id: string) => {
    freshSinceClear.delete(id);
    let removed = list$.get().find((x) => x.id === id);
    let time = Math.max(Date.now(), removed?.updated ?? 0);
    // Include pending saves and edits from other tabs in the deletion's timestamp. Unlike
    // a remote deletion, this is a fresh local action and must remove the currently stored copy.
    const list = await db.update<T[]>(key, (saved) => normalizeAll(saved).filter((item) => {
      if (item.id !== id) return true;
      time = Math.max(time, item.updated);
      removed = item;
      return false;
    }));
    list$.set(list);
    await forget([id], time);
    freshSinceClear.delete(id);
    channel?.postMessage(null);
    changeHandler();
    return removed;
  };
  /** Merges another copy (a backup or a synced device) — `restore`: a deleted item comes back as a fresh edit. */
  const merge = (raw: unknown, gone: Record<string, number>, restore: boolean) => {
    const now = new Map(list$.get().map((x) => [x.id, x]));
    const removed = restore ? [] : [...now.values()].filter((x) => gone[x.id] >= x.updated).map((x) => x.id);
    removed.forEach((id) => now.delete(id));
    const stamp = Date.now();
    const changed = normalizeAll(raw)
      .filter((x) => (restore || !(gone[x.id] >= x.updated)) && (!now.has(x.id) || now.get(x.id)!.updated < x.updated))
      .map((x) => (restore && gone[x.id] >= x.updated ? { ...x, updated: Math.max(stamp, gone[x.id] + 1) } : x));
    return { changed, removed };
  };
  return { key, list$, normalizeAll, write, save, saveMany, remove, merge, channel };
}

/** Names in the reader's alphabet, case and accents aside: what localeCompare with these options does, with one collator
 * made once instead of one for every comparison (sorting a collection on each save and load made thousands). */
const byWords = new Intl.Collator(undefined, { sensitivity: 'base' }).compare;
const byName = (a: Person, b: Person) => byWords(a.name, b.name);
const people = collection<Person>('people', normalizePerson, byName);
export const usePeople = people.list$.use;
export const getPeople = people.list$.get;

export function blankPerson(name = ''): Person {
  const now = Date.now();
  return { id: uid(), name, icon: null, relation: '', text: '', emotions: [], dates: [], theme: null, created: now, updated: now };
}
export const savePerson = people.save;
/** Deletes a person. Notes they were tagged in stay; the tag just stops showing. */
export const deletePerson = people.remove;

const byTitle = (a: Book, b: Book) => byWords(a.title, b.title);
const books = collection<Book>('books', normalizeBook, byTitle);
export const useBooks = books.list$.use;
export const getBooks = books.list$.get;

export function blankBook(patch: Partial<Book> = {}): Book {
  const now = Date.now();
  return {
    id: uid(), title: '', authors: '', year: null, pages: null, cover: null, olid: null, status: 'want', rating: 0,
    started: null, finished: null, page: null, text: '', emotions: [], from: null, created: now, updated: now, ...patch,
  };
}
export const saveBook = books.save;
/** Deletes a book. Notes that mention it keep the mention's title. */
export const deleteBook = books.remove;

const byAdded = (a: Song, b: Song) => b.created - a.created;
const songs = collection<Song>('songs', normalizeSong, byAdded);
export const useSongs = songs.list$.use;
export const getSongs = songs.list$.get;

export function blankSong(music: Music, patch: Partial<Song> = {}): Song {
  const now = Date.now();
  return { id: uid(), music, repeat: false, rating: 0, text: '', emotions: [], from: null, days: [], added: null, lists: [], created: now, updated: now, ...patch };
}
export const saveSong = songs.save;
export const saveSongs = songs.saveMany;
/** Takes music out of your collection. Notes it's attached to keep it. */
export const deleteSong = songs.remove;
/** The kept copy of a piece of music, if it's in your collection. */
export const findSong = (list: Song[], m: Pick<Music, 'kind' | 'id'>) => list.find((x) => x.music.kind === m.kind && x.music.id === m.id);

/** The song of a day. Two devices picking different ones before syncing: the latest pick wins. */
export const songOfDay = (list: Song[], day: string) =>
  list.reduce<Song | null>((best, s) => (s.days.includes(day) && (!best || s.updated > best.updated) ? s : best), null);

/** Makes `song` the song of `day` (taking the day from whichever song had it), or with `song` null, clears the day. */
export async function pickSongOfDay(song: Song | null, day: string) {
  const list = getSongs();
  const fresh = song && list.find((s) => s.id === song.id);
  for (const s of list) if (s !== fresh && s.days.includes(day)) await saveSong({ ...s, days: s.days.filter((d) => d !== day) });
  if (fresh && !fresh.days.includes(day)) await saveSong({ ...fresh, days: [...fresh.days, day].sort().slice(-MAX_SONG_DAYS) });
}

const byStart = (a: Period, b: Period) => b.created - a.created;
const periods = collection<Period>('periods', normalizePeriod, byStart);
export const usePeriods = periods.list$.use;
export const getPeriods = periods.list$.get;

export function blankPeriod(patch: Partial<Period> = {}): Period {
  const now = Date.now();
  return { id: uid(), name: '', text: '', emotions: [], songs: [], start: null, end: null, created: now, updated: now, ...patch };
}
export const savePeriod = periods.save;
/** Forgets a period. Its songs stay in your records. */
export const deletePeriod = periods.remove;

const byRepoName = (a: Repo, b: Repo) => byWords(a.name, b.name);
const repos = collection<Repo>('repos', normalizeRepo, byRepoName);
export const useRepos = repos.list$.use;
export const getRepos = repos.list$.get;

export function blankRepo(patch: Partial<Repo> & Pick<Repo, 'id'>): Repo {
  const now = Date.now();
  return { name: '', description: '', language: '', private: false, url: '', rating: 0, text: '', emotions: [], created: now, updated: now, ...patch };
}
export const saveRepo = repos.save;
/** Takes a repo out of your journal. The repo itself on GitHub is untouched. */
export const deleteRepo = repos.remove;

/* ---------- workouts (lib/fitness.ts): plans, the workouts you did, weigh-ins and exercises of your own ---------- */

const byRoutineName = (a: Routine, b: Routine) => byWords(a.name, b.name) || a.created - b.created;
const routines = collection<Routine>('routines', normalizeRoutine, byRoutineName);
export const useRoutines = routines.list$.use;
export const getRoutines = routines.list$.get;
export const saveRoutine = routines.save;
/** Forgets a plan. The workouts done from it stay. */
export const deleteRoutine = routines.remove;

const byStarted = (a: Workout, b: Workout) => b.start - a.start;
const workouts = collection<Workout>('workouts', normalizeWorkout, byStarted);
export const useWorkouts = workouts.list$.use;
export const getWorkouts = workouts.list$.get;
export const saveWorkout = workouts.save;
export const deleteWorkout = workouts.remove;

const byDay = (a: WeighIn, b: WeighIn) => (a.day === b.day ? b.updated - a.updated : a.day < b.day ? 1 : -1);
const weighins = collection<WeighIn>('weighins', normalizeWeighIn, byDay);
export const useWeighIns = weighins.list$.use;
export const getWeighIns = weighins.list$.get;
export const saveWeighIn = weighins.save;
export const deleteWeighIn = weighins.remove;

const byMoveName = (a: MyMove, b: MyMove) => byWords(a.name, b.name);
const moves = collection<MyMove>('moves', normalizeMyMove, byMoveName);
export const useMyMoves = moves.list$.use;
export const getMyMoves = moves.list$.get;
export const saveMyMove = moves.save;
/** Forgets an exercise you made. Plans and workouts that have it keep it. */
export const deleteMyMove = moves.remove;

type Collection = ReturnType<typeof collection<any>>;
const COLLECTIONS: Collection[] = [people, books, songs, repos, periods, routines, workouts, weighins, moves];
type CollectionKey = 'people' | 'books' | 'songs' | 'repos' | 'periods' | 'routines' | 'workouts' | 'weighins' | 'moves';
let clearRevision = 0;
let lastClearAt = 0;
const freshSinceClear = new Set<string>();

/** A wipe takes precedence over a remote merge or backup that was already loading when it began. */
async function discardClearedRecords(revision: number, records: { id: string; updated: number }[]) {
  if (revision === clearRevision) return false;
  // Remote collection writes can finish after the wipe too, so track fresh local saves explicitly.
  // Notes also expose pending local edits optimistically; keep those until their own save settles.
  const fresh = new Set([...freshSinceClear, ...entries$.get().map((entry) => entry.id)]);
  const gone: Record<string, number> = Object.create(null);
  for (const record of records)
    if (!fresh.has(record.id)) gone[record.id] = Math.max(gone[record.id] ?? 0, lastClearAt, record.updated);
  deleted = combineDeleted(deleted, gone);
  const committed = await db.reconcileEntries<Entry>([], deleted, normalize);
  deleted = combineDeleted(deleted, committed.deleted);
  await Promise.all(COLLECTIONS.map((c) => c.write([], gone, false, false)));
  COLLECTIONS.forEach((c) => c.channel?.postMessage(null));
  changeHandler();
  return true;
}

/* ---------- deletions: remembered (id → when) so a synced device doesn't bring the entry back ---------- */

let deleted: Record<string, number> = Object.create(null);
export const getDeleted = () => deleted;

async function persistDeleted() {
  const changes = deleted;
  deleted = await db.update<Record<string, number>>('deleted', (saved) => combineDeleted(saved ?? {}, changes));
}

async function forget(ids: string[], now = Date.now()) {
  deleted = Object.assign(Object.create(null), deleted);
  ids.forEach((id) => (deleted[id] = Math.max(deleted[id] ?? 0, now)));
  await persistDeleted();
}

/* ---------- icon cache: bodies of icons used by notes, so lists render without loading icon sets ---------- */

const icons$ = observable<Record<string, string>>({});
export const useIconCache = icons$.use;
export async function rememberIcon(id: string, body: string) {
  if (icons$.get()[id] === body) return;
  const next = { ...icons$.get(), [id]: body };
  icons$.set(next);
  await db.set('icons', next);
}

export async function init() {
  const [list, icons, gone, ...saved] = await Promise.all([
    db.all<Entry>(), db.get<Record<string, string>>('icons'), db.get<Record<string, number>>('deleted'), ...COLLECTIONS.map((c) => db.get<unknown[]>(c.key)),
  ]);
  entries$.set(newestById(list.map(normalize).filter(Boolean) as Entry[]).sort(byNewest));
  COLLECTIONS.forEach((c, i) => c.list$.set(c.normalizeAll(saved[i])));
  icons$.set(icons ?? {});
  deleted = combineDeleted(Object.create(null), gone ?? {});
  ready$.set(true);
  prunePhotos(new Set(entries$.get().flatMap((e) => photosOf(e).map((p) => p.id)))).catch(() => {});
}

/* ---------- backup ---------- */

const str = (v: unknown, max = 100_000) => (typeof v === 'string' ? v.slice(0, max) : '');
const dimension = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
const normalizeEmotions = (raw: unknown, max: number) => Array.isArray(raw)
  ? [...new Set(raw.filter((id): id is string => typeof id === 'string' && Object.hasOwn(EMOTION, id)))].slice(0, max)
  : [];

/** Duplicate records in a backup or remote copy must never let an older edit win. */
function newestById<T extends { id: string; updated: number }>(list: T[]): T[] {
  const newest = new Map<string, T>();
  for (const item of list) if (!newest.has(item.id) || newest.get(item.id)!.updated <= item.updated) newest.set(item.id, item);
  return [...newest.values()];
}

const webImage = (i: any): WebImage | null =>
  i && /^https:\/\//.test(i.url)
    ? {
        url: str(i.url, 2000),
        thumb: /^https:\/\//.test(i.thumb) ? str(i.thumb, 2000) : undefined,
        w: dimension(i.w),
        h: dimension(i.h),
        link: /^https:\/\//.test(i.link) ? str(i.link, 2000) : undefined,
        title: str(i.title, 300) || undefined,
        credit: str(i.credit, 300) || undefined,
      }
    : null;
const photo = (p: any): Photo | null =>
  p && typeof p.id === 'string' && PHOTO_ID.test(p.id) ? { id: p.id, w: dimension(p.w) ?? 1, h: dimension(p.h) ?? 1 } : null;

const unit = (v: unknown) => Math.min(1, Math.max(0, Number(v)));
const crop = (c: any): Crop | null =>
  c && [c.x, c.y, c.zoom].every(Number.isFinite) ? { x: unit(c.x), y: unit(c.y), zoom: Math.min(MAX_ZOOM, Math.max(1, +c.zoom)) } : null;

const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);

export function normalizePlace(p: any): Place | null {
  const lat = num(p?.lat, -90, 90), lon = num(p?.lon, -180, 180);
  return lat === null || lon === null ? null : { lat: Math.round(lat * 1000) / 1000, lon: Math.round(lon * 1000) / 1000, name: str(p.name, 120) };
}

export function normalizeWeather(w: any): Weather | null {
  const code = num(w?.code, 0, 99), temp = num(w?.temp, -90, 60), daylight = num(w?.daylight, 0, 24);
  if (!w || !isDateKey(w.day) || code === null || temp === null || daylight === null) return null;
  return { day: w.day, code: Math.round(code), temp: Math.round(temp * 10) / 10, daylight: Math.round(daylight * 100) / 100, ...(typeof w.dark === 'boolean' ? { dark: w.dark } : {}) };
}

function normalizeMusic(m: any): Music | null {
  if (!m || !MUSIC_KINDS.includes(m.kind) || !/^[A-Za-z0-9]{10,40}$/.test(m.id)) return null;
  return {
    kind: m.kind, id: m.id, title: str(m.title, 300) || 'Untitled', sub: str(m.sub, 300) || undefined,
    image: /^https:\/\//.test(m.image) ? str(m.image, 2000) : undefined, link: `https://open.spotify.com/${m.kind}/${m.id}`,
    ...(str(m.album, 300) && { album: str(m.album, 300) }),
    ...(Number.isSafeInteger(m.ms) && m.ms > 0 && m.ms < 864e5 && { ms: m.ms }),
  };
}

function normalizeShare(raw: any): Share | null {
  return raw && typeof raw.token === 'string' && /^[A-Za-z0-9_-]{32}$/.test(raw.token) && typeof raw.hash === 'string' && raw.hash.length <= 40
    ? { token: raw.token, hash: raw.hash, ...(Array.isArray(raw.parts) && { parts: SHARE_PARTS.filter((p) => raw.parts.includes(p)) }) }
    : null;
}

/** A stored note's id and edit time when normalize keeps both as they are (nearly always), else null. */
const plainEntry = (raw: any): { id: string; updated: number } | null =>
  raw && typeof raw === 'object' && typeof raw.id === 'string' && raw.id && raw.id.length <= 40 && Number.isFinite(raw.updated) && isDateKey(raw.date) ? raw : null;

/** Coerces untrusted input (imports) into a valid Entry, or null. */
function normalize(raw: any): Entry | null {
  if (!raw || typeof raw !== 'object' || !isDateKey(raw.date)) return null;
  const now = Date.now();
  const created = Number.isFinite(raw.created) ? raw.created : Number.isFinite(raw.time) ? raw.time : now;
  const images: WebImage[] = Array.isArray(raw.images) ? raw.images.map(webImage).filter(Boolean).slice(0, 12) : [];
  const coverPhoto = photo(raw.cover?.photo);
  const coverImage = webImage(raw.cover?.image);
  const coverPic: Cover | null = coverPhoto ? { photo: coverPhoto } : coverImage ? { image: coverImage } : null;
  const coverCrop = crop(raw.cover?.crop);
  return {
    id: str(raw.id, 40) || uid(),
    kind: raw.kind === 'checkin' ? 'checkin' : 'note',
    title: str(raw.title, 300),
    icon: typeof raw.icon === 'string' && /^[te]:[a-z0-9-]+$/.test(raw.icon) ? raw.icon : null,
    text: dropImageLinks(typeof raw.text === 'string' ? raw.text : '', images),
    emotions: normalizeEmotions(raw.emotions, 3),
    intensity: Math.min(5, Math.max(1, Math.round(Number(raw.intensity) || 3))),
    date: raw.date,
    dateEnd: isDateKey(raw.dateEnd) && raw.dateEnd > raw.date ? raw.dateEnd : null,
    time: Number.isFinite(raw.time) ? raw.time : now,
    images,
    photos: Array.isArray(raw.photos) ? raw.photos.map(photo).filter(Boolean).slice(0, 20) : [],
    music: Array.isArray(raw.music) ? (raw.music.map(normalizeMusic).filter(Boolean) as Music[]).slice(0, 20) : [],
    people: Array.isArray(raw.people) ? [...new Set(raw.people.filter((x: unknown) => typeof x === 'string' && x.length <= 40) as string[])].slice(0, 20) : [],
    cover: coverPic && (coverCrop ? { ...coverPic, crop: coverCrop } : coverPic),
    pinned: raw.kind !== 'checkin' && raw.pinned === true,
    highlighted: raw.kind !== 'checkin' && raw.highlighted === true,
    ...(raw.kind !== 'checkin' && Number.isInteger(raw.recap) && raw.recap > 1900 && raw.recap < 3000 && { recap: raw.recap as number }),
    share: raw.kind !== 'checkin' ? normalizeShare(raw.share) : null,
    place: normalizePlace(raw.place),
    weather: normalizeWeather(raw.weather),
    created,
    updated: Number.isFinite(raw.updated) ? raw.updated : created,
  };
}

/** Coerces untrusted input into a valid Person, or null. */
function normalizePerson(raw: any): Person | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || raw.id.length > 40) return null;
  const now = Date.now();
  return {
    id: raw.id,
    name: str(raw.name, 120),
    icon: typeof raw.icon === 'string' && /^[te]:[a-z0-9-]+$/.test(raw.icon) ? raw.icon : null,
    relation: str(raw.relation, 60),
    text: typeof raw.text === 'string' ? raw.text : '',
    emotions: normalizeEmotions(raw.emotions, MAX_PERSON_EMOTIONS),
    dates: Array.isArray(raw.dates) ? (raw.dates.map(normalizeKeyDate).filter(Boolean) as KeyDate[]).slice(0, MAX_KEY_DATES) : [],
    theme: normalizeMusic(raw.theme),
    created: Number.isFinite(raw.created) ? raw.created : now,
    updated: Number.isFinite(raw.updated) ? raw.updated : now,
  };
}

const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function normalizeKeyDate(raw: any): KeyDate | null {
  if (!raw || typeof raw !== 'object' || typeof raw.md !== 'string') return null;
  const m = /^(\d\d)-(\d\d)$/.exec(raw.md);
  if (!m || +m[1] < 1 || +m[1] > 12 || +m[2] < 1 || +m[2] > DAYS_IN[+m[1] - 1]) return null;
  const kind: KeyDateKind = raw.kind === 'birthday' || raw.kind === 'anniversary' ? raw.kind : 'other';
  const year = Number.isInteger(raw.year) && raw.year >= 1800 && raw.year <= 9999 ? raw.year : null;
  return { id: typeof raw.id === 'string' && raw.id && raw.id.length <= 40 ? raw.id : uid(), kind, label: str(raw.label, 60), md: raw.md, year };
}

const httpsUrl = (v: unknown) => (typeof v === 'string' && /^https:\/\//.test(v) ? v.slice(0, 2000) : null);
const dayOrNull = (v: unknown) => (isDateKey(v) ? v : null);
const intOrNull = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : null);

/** Coerces untrusted input into a valid Book, or null. */
function normalizeBook(raw: any): Book | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || raw.id.length > 40) return null;
  const now = Date.now();
  return {
    id: raw.id,
    title: str(raw.title, 300),
    authors: str(raw.authors, 300),
    year: intOrNull(raw.year, 9999),
    pages: intOrNull(raw.pages, 100_000),
    cover: httpsUrl(raw.cover),
    olid: typeof raw.olid === 'string' && /^\/works\/OL\d+W$/.test(raw.olid) ? raw.olid : null,
    status: BOOK_STATUSES.includes(raw.status) ? raw.status : 'want',
    rating: Math.min(5, Math.max(0, Math.round(Number(raw.rating) || 0))),
    started: dayOrNull(raw.started),
    finished: dayOrNull(raw.finished),
    page: intOrNull(raw.page, 100_000),
    text: typeof raw.text === 'string' ? raw.text : '',
    emotions: normalizeEmotions(raw.emotions, MAX_PERSON_EMOTIONS),
    from: typeof raw.from === 'string' && raw.from.length <= 40 ? raw.from : null,
    created: Number.isFinite(raw.created) ? raw.created : now,
    updated: Number.isFinite(raw.updated) ? raw.updated : now,
  };
}

/** Coerces untrusted input into a valid Song, or null. */
function normalizeSong(raw: any): Song | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || raw.id.length > 40) return null;
  const music = normalizeMusic(raw.music);
  if (!music) return null;
  const now = Date.now();
  return {
    id: raw.id,
    music,
    repeat: raw.repeat === true,
    rating: Math.min(5, Math.max(0, Math.round(Number(raw.rating) || 0))),
    text: typeof raw.text === 'string' ? raw.text : '',
    emotions: normalizeEmotions(raw.emotions, MAX_PERSON_EMOTIONS),
    from: typeof raw.from === 'string' && raw.from.length <= 40 ? raw.from : null,
    days: Array.isArray(raw.days) ? [...new Set(raw.days.filter(isDateKey) as string[])].sort().slice(-MAX_SONG_DAYS) : [],
    added: Number.isFinite(raw.added) && raw.added > 0 ? raw.added : null,
    lists: Array.isArray(raw.lists) ? [...new Set(raw.lists.filter((x: unknown) => typeof x === 'string' && /^[A-Za-z0-9]{10,40}$/.test(x)) as string[])].slice(0, 20) : [],
    created: Number.isFinite(raw.created) ? raw.created : now,
    updated: Number.isFinite(raw.updated) ? raw.updated : now,
  };
}

/** Coerces untrusted input into a valid Period, or null. */
function normalizePeriod(raw: any): Period | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || raw.id.length > 40) return null;
  const now = Date.now();
  return {
    id: raw.id,
    name: str(raw.name, 120),
    text: typeof raw.text === 'string' ? raw.text.slice(0, 20_000) : '',
    emotions: normalizeEmotions(raw.emotions, MAX_PERSON_EMOTIONS),
    songs: Array.isArray(raw.songs) ? [...new Set(raw.songs.filter((x: unknown) => typeof x === 'string' && x.length <= 40) as string[])].slice(0, MAX_PERIOD_SONGS) : [],
    ...(Number.isFinite(raw.start) && Number.isFinite(raw.end) && raw.start <= raw.end ? { start: raw.start, end: raw.end } : { start: null, end: null }),
    created: Number.isFinite(raw.created) ? raw.created : now,
    updated: Number.isFinite(raw.updated) ? raw.updated : now,
  };
}

/** Coerces untrusted input into a valid Repo, or null. */
function normalizeRepo(raw: any): Repo | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !/^gh\d{1,15}$/.test(raw.id)) return null;
  const now = Date.now();
  return {
    id: raw.id,
    name: str(raw.name, 200),
    description: str(raw.description, 400),
    language: str(raw.language, 40),
    private: raw.private === true,
    url: typeof raw.url === 'string' && raw.url.startsWith('https://github.com/') ? raw.url.slice(0, 500) : '',
    rating: Math.min(5, Math.max(0, Math.round(Number(raw.rating) || 0))),
    text: typeof raw.text === 'string' ? raw.text : '',
    emotions: normalizeEmotions(raw.emotions, MAX_PERSON_EMOTIONS),
    created: Number.isFinite(raw.created) ? raw.created : now,
    updated: Number.isFinite(raw.updated) ? raw.updated : now,
  };
}

const LAST_EXPORT = 'mm-last-export';
/** When this device last saved a backup (ms), or 0. */
export function lastExport() {
  try { return Number(localStorage.getItem(LAST_EXPORT)) || 0; } catch { return 0; }
}

export async function exportJSON() {
  const entries = entries$.get();
  try { localStorage.setItem(LAST_EXPORT, String(Date.now())); } catch {}
  const photos = await exportPhotos(new Set(entries.flatMap((e) => photosOf(e).map((p) => p.id))));
  return JSON.stringify({ app: 'my-mind', version: 1, exported: new Date().toISOString(), entries, people: getPeople(), books: getBooks(), songs: getSongs(), repos: getRepos(), periods: getPeriods(),
    routines: getRoutines(), workouts: getWorkouts(), weighins: getWeighIns(), moves: getMyMoves(), photos }, null, 1);
}

/** Merges a backup: newer copies win, nothing is deleted. Returns number of entries added or updated. */
export async function importJSON(text: string) {
  const revision = clearRevision;
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || (!Array.isArray(data) && data.entries !== undefined && !Array.isArray(data.entries)))
    throw new Error('This backup does not contain a valid journal.');
  const incoming = newestById((Array.isArray(data) ? data : data.entries ?? []).map(normalize).filter(Boolean) as Entry[]);
  // Photos can be missing even when the note itself is already up to date. Read the current
  // journal afterwards, so edits made while those photos are loading are kept.
  const restoredPhotos = await importPhotos(data?.photos, new Set(incoming.flatMap((e) => photosOf(e).map((p) => p.id))));
  const interrupted = () => ({ changed: 0, people: 0, books: 0, songs: 0, repos: 0, photos: restoredPhotos, total: incoming.length, icons: [] as string[] });
  const incomingCollections = () => COLLECTIONS.flatMap((c) => c.normalizeAll(data?.[c.key]));
  if (revision !== clearRevision && await discardClearedRecords(revision, [...incoming, ...incomingCollections()])) return interrupted();
  // A stale tab must not replace another tab's newer durable note. Restored deletions count as fresh edits.
  const { entries: durable, changed, deleted: committedDeleted } = await db.reconcileEntries(incoming, deleted, normalize, true);
  deleted = combineDeleted(deleted, committedDeleted);
  if (revision !== clearRevision && await discardClearedRecords(revision, [...incoming, ...durable, ...incomingCollections()])) return interrupted();
  const current = newestById([...durable, ...entries$.get()]).filter((e) => !(deleted[e.id] >= e.updated));
  entries$.set(current.sort(byNewest));

  const merged = COLLECTIONS.map((c) => c.merge(data?.[c.key], deleted, true).changed);
  await Promise.all(COLLECTIONS.map((c, i) => merged[i].length && c.write(merged[i])));
  if (revision !== clearRevision && await discardClearedRecords(revision, [...incoming, ...durable, ...incomingCollections()])) return interrupted();
  const [pChanged, bChanged, sChanged, rChanged] = merged;

  if (changed.length || merged.some((m) => m.length) || restoredPhotos) changeHandler();
  return {
    changed: changed.length, people: pChanged.length, books: bChanged.length, songs: sChanged.length, repos: rChanged.length, photos: restoredPhotos, total: incoming.length,
    icons: iconsOf([...changed, ...pChanged]),
  };
}

const iconsOf = (list: { icon: string | null }[]) => [...new Set(list.map((e) => e.icon).filter(Boolean))] as string[];

/**
 * Merges another device's copy: the newest edit of each entry wins, and a deletion wins over edits made before it.
 * Returns the entries that were added or updated here (their photos may still need fetching) and how many were removed.
 */
export async function mergeSynced(raw: { entries?: unknown; deleted?: unknown } & Partial<Record<CollectionKey, unknown>>) {
  const revision = clearRevision;
  const incoming = newestById((Array.isArray(raw.entries) ? raw.entries : []).map(normalize).filter(Boolean) as Entry[]);
  const nextDeleted = combineDeleted(deleted, raw.deleted as Record<string, number>);
  // Another tab may have committed newer notes since this tab last loaded. Compare and write atomically,
  // then retain optimistic edits made here while that transaction was running.
  // Stored notes this page already holds as new or newer are compared by id and time alone (db.ts, Skim): this page's
  // copy wins over them below anyway.
  const held = new Map(entries$.get().map((e) => [e.id, e.updated]));
  const { entries: durable, changed, removed, deleted: committedDeleted } = await db.reconcileEntries(incoming, nextDeleted, normalize, false,
    { plain: plainEntry, wanted: (id, updated) => !(held.get(id)! >= updated) });
  // Local deletions can happen while IndexedDB is busy; neither their tombstones nor their visible removal
  // may be replaced by the snapshot taken when this merge began.
  deleted = combineDeleted(deleted, committedDeleted);
  const incomingCollections = () => COLLECTIONS.flatMap((c) => c.normalizeAll(raw[c.key as CollectionKey]));
  if (revision !== clearRevision && await discardClearedRecords(revision, [...incoming, ...durable, ...incomingCollections()]))
    return { changed: [] as Entry[], removed: removed.length, icons: [] as string[] };
  const current = new Map(newestById([
    ...durable, ...entries$.get(),
  ]).filter((e) => !(deleted[e.id] >= e.updated)).map((e) => [e.id, e]));

  // People, books, songs and repos follow the same rules. Older app versions don't send them: then nothing changes here.
  const merged = COLLECTIONS.map((c) => ({ c, ...c.merge(raw[c.key as CollectionKey], deleted, false) }));

  const visible = entries$.get();
  if (visible.length !== current.size || visible.some((e) => current.get(e.id) !== e)) entries$.set([...current.values()].sort(byNewest));
  await Promise.all([
    persistDeleted(),
    ...merged.map((m) => (m.changed.length || m.removed.length ? m.c.write(m.changed, Object.fromEntries(m.removed.map((id) => [id, deleted[id]])), false, false) : null)),
  ]);
  if (revision !== clearRevision && await discardClearedRecords(revision, [...incoming, ...durable, ...incomingCollections()]))
    return { changed: [] as Entry[], removed: removed.length, icons: [] as string[] };
  merged.forEach((m) => (m.changed.length || m.removed.length) && m.c.channel?.postMessage(null));
  return { changed, removed: removed.length, icons: iconsOf([...changed, ...merged[0].changed]) };
}

export async function deleteAll() {
  const records: { id: string; updated: number }[] = [...entries$.get(), ...COLLECTIONS.flatMap((c) => c.list$.get())];
  const ids = records.map((record) => record.id);
  const stamp = records.reduce((latest, record) => Math.max(latest, record.updated), Date.now());
  clearRevision++;
  lastClearAt = stamp;
  freshSinceClear.clear();
  entries$.set([]);
  COLLECTIONS.forEach((c) => c.list$.set([]));
  await Promise.all([db.clear(), clearPhotos(), ...COLLECTIONS.map((c) => c.write([], {}, true, false)), forget(ids, stamp)]);
  COLLECTIONS.forEach((c) => c.channel?.postMessage(null));
  changeHandler();
}

/* ---------- settings (small, synchronous → localStorage) ---------- */

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  weekStart: 0 | 1;
  picker: 'grid' | 'wheel';
  density: 'cards' | 'compact';
  weather: boolean;         // add the weather to entries
  places: boolean;          // save where you are with new entries
  home: Place | null;       // the weather's place when yours isn't saved, and for older entries
  blur: boolean;            // blur notes and people on screen, for when someone's looking over your shoulder
}
const SETTINGS_KEY = 'mm-settings';
function loadSettings(): Settings {
  let s: Partial<Settings> = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) s = parsed;
  } catch {}
  return {
    theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system', weekStart: s.weekStart === 0 ? 0 : 1, picker: s.picker === 'wheel' ? 'wheel' : 'grid', density: s.density === 'compact' ? 'compact' : 'cards',
    weather: s.weather === true, places: s.places === true, home: normalizePlace(s.home), blur: s.blur === true,
  };
}
const settings$ = observable<Settings>(loadSettings());
export const useSettings = settings$.use;
export const getSettings = settings$.get;
export function setSettings(patch: Partial<Settings>) {
  settings$.set({ ...settings$.get(), ...patch });
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings$.get()));
  } catch {}
  applyTheme();
}

const darkMq = matchMedia('(prefers-color-scheme: dark)');
export function applyTheme() {
  const t = settings$.get().theme;
  const dark = t === 'dark' || (t === 'system' && darkMq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.toggleAttribute('data-blur', settings$.get().blur);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#141413' : '#fafaf9');
}
darkMq.addEventListener('change', applyTheme);

/* ---------- toasts ---------- */

export interface Toast { id: number; text: string; action?: { label: string; run: () => unknown } }
const toasts$ = observable<Toast[]>([]);
export const useToasts = toasts$.use;
let toastId = 0;
export function toast(text: string, action?: Toast['action']) {
  const t = { id: ++toastId, text, action };
  toasts$.set([...toasts$.get().slice(-2), t]);
  const due = () => (held ? setTimeout(due, 1000) : dismissToast(t.id));
  setTimeout(due, action ? 5000 : 2600);
}
/** While a toast is pointed at, touched or focused none of them leave, so an Undo doesn't go as you reach for it. */
let held = false;
export const holdToasts = (on: boolean) => void (held = on);
export const dismissToast = (id: number) => toasts$.set(toasts$.get().filter((x) => x.id !== id));
