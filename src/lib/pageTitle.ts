// The browser tab's name: the page you're on, or the person, book, song, repo or note it shows, so tabs and the history
// tell them apart. Under "Blur notes & people" only the kind of page is named.
import { useEffect } from 'preact/hooks';
import { WHEEL } from '../data/wheel';
import { t } from './i18n';
import { noteLabel } from './links';
import type { Route } from './router';
import { useBooks, useEntries, usePeople, useRepos, useSettings, useSongs } from './store';

const PAGES = new Map(WHEEL.flatMap((n) => n.kids ?? [n]).map((n) => [n.to || 'journal', n.name]));
const OTHER: Partial<Record<Route['name'], string>> = { tracker: t('Check in'), map: t('Map'), mind: t('What’s on your mind'), note: t('Note'), person: t('Person'), book: t('Book'), song: t('Music'), repo: t('Repos') };

export function usePageTitle({ name, id }: Route) {
  const entries = useEntries(), people = usePeople(), books = useBooks(), songs = useSongs(), repos = useRepos();
  const { blur } = useSettings();
  let own: string | undefined;
  if (id && id !== 'new' && !blur) {
    if (name === 'note') {
      const e = entries.find((x) => x.id === id);
      own = e && noteLabel(e);
    } else if (name === 'person') own = people.find((x) => x.id === id)?.name;
    else if (name === 'book') own = books.find((x) => x.id === id)?.title;
    else if (name === 'song') own = songs.find((x) => x.id === id)?.music.title;
    else if (name === 'repo') own = repos.find((x) => x.id === id)?.name.split('/').pop();
  }
  const title = own?.trim() || PAGES.get(name) || OTHER[name];
  useEffect(() => {
    document.title = title && name !== 'journal' ? `${title} · My Mind` : 'My Mind';
  }, [title, name]);
}
