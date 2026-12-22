// A way back to a workout left going, on every page but the ones it would be in the way of: how long it's been, a tap
// from it. It's part of the first load, so it keeps to the store and the basics.
import { useEffect, useState } from 'preact/hooks';
import { navigate, type RouteName } from '../../lib/router';
import { useWorkouts } from '../../lib/store';
import { t } from '../../lib/i18n';
import { Icon } from '../icons';
import '../../styles/live-cue.css';

/** The workout and its neighbours, and the pages that are a screen of their own. */
const HIDDEN: RouteName[] = ['workout', 'training', 'pushups', 'advent', 'note', 'map', 'intro'];

export function LiveCue({ route }: { route: RouteName }) {
  const live = useWorkouts().find((w) => w.end === null);
  // a channel being watched fills the screen too
  const show = !!live && !HIDDEN.includes(route) && !(route === 'watch' && /[?&]channel=/.test(location.hash));
  return show ? <Cue start={live.start} /> : null;
}

function Cue({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);
  const m = Math.max(0, Math.floor((now - start) / 60_000));
  const time = m < 60 ? t('{n} min', { n: m }) : t('{h} h {m} min', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') });
  const label = `${t('Workout in progress')}, ${time}. ${t('Back to your workout')}`;
  return (
    <button class="live-cue glass" onClick={() => navigate('workout')} aria-label={label} title={label}>
      <Icon name="barbell" size={18} />
      <span class="live-cue-what">{t('Workout in progress')}</span>
      <b>{time}</b>
    </button>
  );
}
