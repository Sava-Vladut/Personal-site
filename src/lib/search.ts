// The journal's search: what it looks through in each note, and getting that ready before the first key is typed.
import { EMOTION } from '../data/emotions';
import { pictureWords, plainText } from './body';
import { commentWords } from './comments';
import { dropTags } from './inline';
import { stripMarkdown } from './markdown';
import type { Entry } from './store';

/** The id part of a tag or link (`note:<id>|`), which search shouldn't match. */
const TAG_ID = /(\[\[|@\[|♪\[)(?:note|book|person|song|trap|law):[^\]|\n]+\|/g;

/** What search looks through in a note (what your comments on it say too: your own words), worked out once per version
 * of it (a saved note is a new object), so typing a search doesn't re-read every note's text on every key. */
const searchText = new WeakMap<Entry, string>();
export function haystack(e: Entry) {
  let s = searchText.get(e);
  if (s === undefined) {
    s = `${e.title} ${dropTags(plainText(e.text)).replace(TAG_ID, '$1')} ${commentWords(e.text).join(' ')} ${pictureWords(e.text)} ${e.emotions.map((id) => EMOTION[id]?.name).join(' ')} ${e.music.map((m) => `${m.title} ${m.sub ?? ''}`).join(' ')} ${e.place?.name ?? ''}`.toLowerCase();
    searchText.set(e, s);
  }
  return s;
}

/** The words of a search: every one must be in a note. */
export const wordsOf = (q: string) => q.trim().toLowerCase().split(/\s+/).filter(Boolean);

/** Finds a search's words, to mark them where they show (the longest first, so "sunday" isn't marked as "sun"); null for no search. */
export function finderOf(q: string): RegExp | null {
  const words = wordsOf(q).sort((a, b) => b.length - a.length);
  return words.length ? new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'i') : null;
}

const plainOf = new WeakMap<Entry, string>();
/** How much of the note shows before the word found, and in all. */
const BEFORE = 60, AROUND = 240;
/** The part of a note's words a search found, cut at whole words; '' when its words don't have it (its title, a feeling or a person does). */
export function foundIn(e: Entry, find: RegExp) {
  let text = plainOf.get(e);
  if (text === undefined) plainOf.set(e, (text = stripMarkdown(plainText(e.text)).replace(/\n\s*\n+/g, '\n').trim()));
  const at = text.search(find);
  if (at < 0) return '';
  let from = Math.max(0, at - BEFORE);
  if (from) from += Math.max(0, text.slice(from, at).search(/\s/) + 1);
  let to = Math.min(text.length, from + AROUND);
  const gap = to < text.length ? text.slice(from, to).search(/\s\S*$/) : -1;
  if (from + gap > at) to = from + gap;
  // (on one line: short lines before it would push it out of the card)
  return `${from ? '…' : ''}${text.slice(from, to).trim().replace(/\n/g, ' ')}${to < text.length ? '…' : ''}`;
}

/** How long one go at reading notes ahead may hold the page, in ms: well under a frame, so typing and the search bar's
 * unfolding never wait on it. */
const SLICE = 5;

/**
 * Reads every note for search while the search bar opens, a few at a time between frames: with a long journal, reading
 * them all at the first key held that key up for a moment. Anything typed sooner just reads the rest then, as before.
 * Returns how to stop.
 */
export function warmSearch(list: Entry[]): () => void {
  let i = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const step = () => {
    const until = performance.now() + SLICE;
    while (i < list.length && performance.now() < until) haystack(list[i++]);
    if (i < list.length) timer = setTimeout(step, 0);
  };
  timer = setTimeout(step, 0);
  return () => clearTimeout(timer);
}
