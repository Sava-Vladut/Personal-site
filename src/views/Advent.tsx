// The Christmas push-up advent calendar, in the Workout group: 24 doors from 1 to 24 December, each with the push-ups to
// do that day. A door closes itself once that day's push-ups (from the camera, a workout, or ticked here) reach its number;
// ticking one keeps the push-ups as a short workout, like the counter does, so they show in Insights too.
import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { parseKey, todayKey } from '../lib/dates';
import { dayOf } from '../lib/fitness';
import { ADVENT_TOTAL, adventDoors, adventYear, type Door } from '../lib/advent';
import { pushupReps } from '../lib/pushups';
import { onComputer } from '../lib/desktop';
import { deleteWorkout, toast, useReady, useWorkouts } from '../lib/store';
import { count, t } from '../lib/i18n';
import { Icon } from '../components/icons';
import { PageHead } from '../components/PageHead';
import { Sheet } from '../components/Sheet';
import { PushupCounter, unlockSound } from '../components/workout/PushupCounter';
import { savePushups, useBodyWeight } from '../components/workout/shared';
import '../styles/workout.css';
import '../styles/advent.css';

const WORLD = 'anger'; // Christmas red

export function Advent(_: { id: string; query: URLSearchParams }) {
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--accent', `var(--emo-${WORLD})`);
    return () => root.removeProperty('--accent');
  }, []);
  const ready = useReady();
  const workouts = useWorkouts();
  const bw = useBodyWeight();
  const today = todayKey();
  const [openN, setOpenN] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);

  const doors = useMemo(() => {
    const repsOn = new Map<string, number>();
    for (const w of workouts) {
      if (w.end === null) continue;
      const n = pushupReps(w).reduce((a, b) => a + b, 0);
      if (n) repsOn.set(dayOf(w.start), (repsOn.get(dayOf(w.start)) ?? 0) + n);
    }
    return adventDoors(repsOn, today);
  }, [workouts, today]);
  const done = doors.filter((d) => d.state === 'done').length;
  const reps = doors.reduce((n, d) => n + Math.min(d.reps, d.target), 0);
  const now = doors.find((d) => d.day === today);
  const open = doors.find((d) => d.n === openN);
  const left = open ? Math.max(0, open.target - open.reps) : 0;

  const fail = () => toast(t('Couldn’t save the push-ups. Try again.'));
  /** The push-ups a door still needs, kept on its day (now for today's; midday for one you're catching up). */
  const tick = async (d: Door) => {
    const at = d.day === today ? Date.now() : parseKey(d.day).getTime() + 12 * 36e5;
    try {
      const w = await savePushups([d.target - d.reps], at, at, bw);
      setOpenN(null);
      toast(t('Door {n} done!', { n: d.n }), { label: t('Undo'), run: () => deleteWorkout(w.id) });
    } catch {
      fail();
    }
  };
  const counted = async (sets: number[], start: number) => {
    const n = sets.reduce((a, b) => a + b, 0);
    try {
      await savePushups(sets, start, Date.now(), bw);
    } catch {
      return fail();
    }
    setCounting(false);
    setOpenN(null);
    toast(now && now.reps < now.target && now.reps + n >= now.target ? t('Door {n} done!', { n: now.n }) : t('{count} saved', { count: count(n, 'push-up', 'push-ups') }));
  };

  if (!ready) return <div class="page wo-page av-page"><PageHead title={t('Push-up Advent')} wheel world={WORLD} /></div>;
  return (
    <div class="page wo-page av-page">
      <PageHead title={t('Push-up Advent')} wheel world={WORLD} />

      <section class="card av-hero">
        <span class="av-snow" aria-hidden="true" />
        <Icon name="christmas-tree" size={120} stroke={1.25} class="av-tree" />
        <span class="av-label"><Icon name="snowflake" size={14} />{t('Christmas {year}', { year: adventYear(today) })}</span>
        <div class="av-big">
          <span class="av-big-n">{done}</span>
          <span class="av-big-of">{t('of 24 doors done')}</span>
        </div>
        <div class="av-bar" role="progressbar" aria-valuemin={0} aria-valuemax={ADVENT_TOTAL} aria-valuenow={reps}>
          <span style={{ width: `${(reps / ADVENT_TOTAL) * 100}%` }} />
        </div>
        <span class="av-sub">{t('{done} of {total} push-ups', { done: reps.toLocaleString(), total: ADVENT_TOTAL.toLocaleString() })}</span>
        {done === 24 ? (
          <p class="av-line"><Icon name="gift" size={18} />{t('All 24 doors done. Merry Christmas!')}</p>
        ) : !now ? (
          <p class="av-line"><Icon name="gift" size={18} />{t('Merry Christmas! The calendar is back on 1 December.')}</p>
        ) : now.state === 'done' ? (
          <p class="av-line"><Icon name="circle-check" size={18} />{t('Today’s door is done. See you tomorrow!')}</p>
        ) : (
          <button class="btn av-go wo-wide" onClick={() => setOpenN(now.n)}>
            <Icon name="christmas-tree" size={18} />
            {t('Today: {count}', { count: count(now.target, 'push-up', 'push-ups') })}
          </button>
        )}
      </section>

      <div class="av-grid">
        {doors.map((d) => (
          <button
            key={d.n}
            class={`av-door is-${d.state}`}
            disabled={d.state === 'ahead'}
            onClick={() => setOpenN(d.n)}
            aria-label={`${t('{n} December', { n: d.n })}: ${count(d.target, 'push-up', 'push-ups')}`}
          >
            <span class="av-day">{d.state === 'done' ? <Icon name="check" size={14} stroke={2.5} /> : d.n}</span>
            {d.n === 24 && d.state !== 'done' && <Icon name="gift" size={16} class="av-gift" />}
            <span class="av-reps">{d.target}</span>
            <span class="av-unit">{t('reps')}</span>
          </button>
        ))}
      </div>

      <Sheet open={!!open} onClose={() => setOpenN(null)} title={open && t('{n} December', { n: open.n })}>
        {open && (
          <div class="av-sheet">
            <span class="wo-tile big"><Icon name={open.state === 'done' ? 'circle-check' : open.n === 24 ? 'gift' : 'christmas-tree'} size={26} /></span>
            <p class="av-sheet-n">{count(open.target, 'push-up', 'push-ups')}</p>
            {open.state === 'done' ? (
              <p class="muted">{t('Done: you did {count} that day.', { count: count(open.reps, 'push-up', 'push-ups') })}</p>
            ) : (
              <>
                {open.reps > 0 && <p class="muted">{t('{done} done, {left} to go', { done: open.reps, left })}</p>}
                {open.state === 'missed' && <p class="muted">{t('Missed this one? Do them now and tick it off to catch up.')}</p>}
                {open.state === 'today' && !onComputer() && (
                  <button class="btn btn-primary wo-wide" onClick={() => (unlockSound(), setCounting(true))}>
                    <Icon name="camera" size={18} />
                    {t('Count with the camera')}
                  </button>
                )}
                <button class={`btn wo-wide ${open.state === 'today' && !onComputer() ? '' : 'btn-primary'}`} onClick={() => tick(open)}>
                  <Icon name="check" size={18} />
                  {t('I did them')}
                </button>
              </>
            )}
          </div>
        )}
      </Sheet>

      {counting && <PushupCounter onClose={() => setCounting(false)} onSave={counted} />}
    </div>
  );
}
