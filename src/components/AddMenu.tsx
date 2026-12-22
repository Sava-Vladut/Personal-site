import { useMemo } from 'preact/hooks';
import type { WheelNode } from '../data/wheel';
import { useEntries } from '../lib/store';
import { recapOf, recapYear } from '../lib/recap';
import { t } from '../lib/i18n';
import { formatDate } from '../lib/dates';
import { Icon } from './icons';
import { NavWheel } from './NavWheel';
import { Sky } from './Sky';

// the things to add, round the wheel; each wears a world's colour
export const ADD: WheelNode[] = [
  { id: 'note', name: t('Note'), sub: t('Write about your day'), icon: 'pencil', hue: 'hope-interest', to: 'note/new' },
  { id: 'check-in', name: t('Check-in'), sub: t('How you feel right now'), icon: 'mood-plus', hue: 'calm-safety', to: 'tracker' },
  { id: 'person', name: t('Person'), sub: t('Someone who matters'), icon: 'user-plus', hue: 'love-connection', to: 'person/new' },
  { id: 'book', name: t('Book'), sub: t('Read, reading or wanted'), icon: 'books', hue: 'sadness', to: 'media?tab=books&add' },
  { id: 'music', name: t('Music'), sub: t('A song, album or playlist'), icon: 'vinyl', hue: 'fear', to: 'media?tab=music&add' },
];

/**
 * The + button: it opens a wheel of the things you can add, the same wheel as the places one
 * (components/NavWheel.tsx). On phones the + sits alone in the bottom bar; on desktop it's the
 * sidebar's "New".
 */
export function AddMenu({ label }: { label?: string }) {
  const today = formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' });
  // the year's recap: written once, so once it's there this opens it rather than starting another
  const year = recapYear();
  const recap = recapOf(useEntries(), year)?.id;
  const tree = useMemo<WheelNode[]>(() => [
    ...ADD.slice(0, 1),
    { id: 'recap', name: t('{year} Recap', { year }), sub: recap ? t('Back to every thread of the year') : t('Every thread of the year, in one place'), icon: 'sparkles', hue: 'joy', to: recap ? 'note/' + recap : `note/new?recap=${year}` },
    ...ADD.slice(1),
  ], [year, recap]);
  return (
    <NavWheel
      world="hope-interest"
      tree={tree}
      look={{
        label: t('Add'),
        kicker: today,
        title: t('What would you like to keep?'),
        hint: t('Tap one to add it, the middle to close'),
        class: 'nav-new add-btn glass glass-btn tinted',
        mark: () => (
          <>
            {/* the sidebar's button carries a little sky of its own: clouds that drift behind letters while it's pointed at */}
            {label && <span class="nav-new-sky" aria-hidden="true"><Sky world="hope-interest" small calm /></span>}
            {!label && <span class="add-ping" aria-hidden="true" />}
            <span class="nav-plus"><Icon name="plus" size={label ? 20 : 28} stroke={2} /></span>
            {label && <span class="nav-new-label">{label}</span>}
          </>
        ),
      }}
    />
  );
}
