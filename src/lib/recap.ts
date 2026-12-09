// A year's recap: one big note at the top of the journal that every highlighted note's thread runs into
// (components/Threads.tsx). It starts written from the year itself: its months, the moments you highlighted, the people
// who were in it and how it felt, each a link back to the notes, so the recap holds every thread of the year in one place.
import { shortName } from '../data/emotions';
import { formatDate, shortDate } from './dates';
import { noteLabel } from './links';
import { mentionOfPerson } from './mentions';
import { dayMood } from './mood';
import { plainText } from './body';
import { stripMarkdown } from './markdown';
import type { Entry, Person } from './store';
import { count, t } from './i18n';

/** The year a recap is written for now: this one, or last year's while January and February look back on it. */
export function recapYear(now = new Date()) {
  return now.getMonth() < 2 ? now.getFullYear() - 1 : now.getFullYear();
}

/** The recap already written for a year, if there is one. */
export const recapOf = (entries: Entry[], year: number) => entries.find((e) => e.recap === year);

/** The notes (not check-ins, not recaps) written in a year. */
export const notesOf = (entries: Entry[], year: number) =>
  entries.filter((e) => e.kind === 'note' && !e.recap && e.date.startsWith(String(year)));

const sizeOf = (e: Entry) => plainText(e.text).trim().length;
const link = (e: Entry) => `[[note:${e.id}|${noteLabel(e).replace(/[\]|\n]/g, ' ').slice(0, 120)}]]`;

/**
 * The moments the year is remembered by: every highlighted note, or the longest ones when nothing was highlighted,
 * oldest first.
 */
export function momentsOf(entries: Entry[], year: number, max = 24) {
  const notes = notesOf(entries, year);
  const lit = notes.filter((e) => e.highlighted);
  const picked = lit.length ? lit : [...notes].sort((a, b) => sizeOf(b) - sizeOf(a)).slice(0, 12);
  return picked.sort((a, b) => a.date.localeCompare(b.date) || a.time - b.time).slice(0, max);
}

/** A line from a note to remember it by: its first sentence that says something, cut short. */
export function memoryLine(e: Entry) {
  const words = stripMarkdown(plainText(e.text)).replace(/\[\[[^\]]*\]\]/g, '').split('\n').map((l) => l.trim()).filter((l) => l.length > 18);
  const first = words[0]?.split(/(?<=[.!?])\s/)[0] ?? '';
  if (!first) return '';
  return Array.from(first).length > 140 ? Array.from(first).slice(0, 139).join('').trimEnd() + '…' : first;
}

/** What a year adds up to, for the recap's card. */
export function yearCounts(entries: Entry[], year: number) {
  const y = String(year);
  const all = entries.filter((e) => !e.recap && e.date.startsWith(y));
  const notes = all.filter((e) => e.kind === 'note');
  return {
    notes: notes.length,
    checkins: all.length - notes.length,
    days: new Set(all.map((e) => e.date)).size,
    threads: notes.filter((e) => e.highlighted).length,
    words: notes.reduce((n, e) => n + (plainText(e.text).match(/\S+/g)?.length ?? 0), 0),
  };
}

/** The recap's first words: the year laid out with links back to it, and room to write what it meant. */
export function recapTemplate(entries: Entry[], people: Person[], year: number) {
  const notes = notesOf(entries, year);
  const felt = entries.filter((e) => !e.recap && e.date.startsWith(String(year)));
  const out: string[] = [];
  out.push(`> ${t('Every thread of {year}, gathered in one place.', { year })}`, '');

  out.push(`# ${t('{year} in a few words', { year })}`, '', '');

  const moments = momentsOf(entries, year);
  if (moments.length) {
    out.push(`# ${t('The moments that stayed')}`);
    for (const e of moments) out.push(`- ${shortDate(e.date)} · ${link(e)}`);
    out.push('');
  }

  const months: string[] = [];
  for (let m = 0; m < 12; m++) {
    const key = `${year}-${String(m + 1).padStart(2, '0')}`;
    const inMonth = notes.filter((e) => e.date.startsWith(key));
    const mood = dayMood(felt.filter((e) => e.date.startsWith(key)));
    if (!inMonth.length && !mood) continue;
    const name = formatDate(new Date(year, m, 1), { month: 'long' });
    const longest = [...inMonth].sort((a, b) => sizeOf(b) - sizeOf(a))[0];
    const bits = [
      inMonth.length ? count(inMonth.length, 'note', 'notes') : '',
      mood ? shortName(mood.worlds[0]) : '',
      longest ? link(longest) : '',
    ].filter(Boolean);
    months.push(`- **${name}** — ${bits.join(' · ')}`);
  }
  if (months.length) out.push(`# ${t('Month by month')}`, ...months, '');

  const seen = new Map<string, number>();
  for (const e of notes) for (const id of e.people) seen.set(id, (seen.get(id) ?? 0) + 1);
  const who = [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => people.find((p) => p.id === id)).filter(Boolean).slice(0, 12) as Person[];
  if (who.length) out.push(`# ${t('The people in it')}`, who.map((p) => mentionOfPerson(p, people)).join(' '), '');

  const mood = dayMood(felt);
  if (mood) {
    const worlds = mood.worlds.slice(0, 3).map((w) => shortName(w));
    out.push(`# ${t('How it felt')}`, t('Mostly {list}.', { list: worlds.join(', ') }), '');
  }

  out.push(`# ${t('What I learned')}`, '', '');
  out.push(`# ${t('What I carry into {year}', { year: year + 1 })}`, '');
  return out.join('\n');
}
