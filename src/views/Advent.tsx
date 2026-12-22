// The Christmas advent calendar, in the Workout group: 24 doors from 1 to 24 December. The first week's doors are
// push-ups: one closes itself once that day's push-ups (from the camera, a workout, or ticked here) reach its number, and
// ticking one keeps the push-ups as a short workout, like the counter does. From 8 December each door is a power workout
// instead, closed by the ⚡ of that day's finished workouts, and they get harder every day (lib/advent.ts).
import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { parseKey, todayKey } from '../lib/dates';
import { dayOf, fmtPower, planPower, workoutPower } from '../lib/fitness';
import { adventDoors, adventYear, usualPower, type Door } from '../lib/advent';
import { countsPushups, pushupReps } from '../lib/pushups';
import { onComputer } from '../lib/desktop';
import { navigate } from '../lib/router';
import { deleteWorkout, toast, useReady, useRoutines, useWorkouts } from '../lib/store';
import { count, LOCALE, t } from '../lib/i18n';
import { Icon } from '../components/icons';
import { PageHead } from '../components/PageHead';
import { Sky } from '../components/Sky';
import { Sheet } from '../components/Sheet';
import { Power } from '../components/fitness';
import { PushupCounter, unlockSound } from '../components/workout/PushupCounter';
import { planName, savePushups, startWorkout, useBodyWeight } from '../components/workout/shared';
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
  const plans = useRoutines();
  const bw = useBodyWeight();
  const today = todayKey();
  const [openN, setOpenN] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);

  const doors = useMemo(() => {
    const repsOn = new Map<string, number>(), powerOn = new Map<string, number>();
    const list = [];
    for (const w of workouts) {
      if (w.end === null) continue;
      const day = dayOf(w.start), power = workoutPower(w);
      const n = pushupReps(w).reduce((a, b) => a + b, 0);
      if (n) repsOn.set(day, (repsOn.get(day) ?? 0) + n);
      if (power) powerOn.set(day, (powerOn.get(day) ?? 0) + power);
      list.push({ day, power, pushupsOnly: w.items.every((it) => countsPushups(it.move)) });
    }
    return adventDoors(repsOn, powerOn, usualPower(list, adventYear(today)), today);
  }, [workouts, today]);
  const done = doors.filter((d) => d.state === 'done').length;
  // each door counts as far as it's got, so the bar moves with every set
  const progress = doors.reduce((a, d) => a + Math.min(1, d.got / d.target), 0) / doors.length;
  const reps = doors.filter((d) => d.kind === 'pushups').reduce((n, d) => n + Math.min(d.got, d.target), 0);
  const repsAll = doors.filter((d) => d.kind === 'pushups').reduce((n, d) => n + d.target, 0);
  const power = doors.filter((d) => d.kind === 'power').reduce((n, d) => n + Math.min(d.got, d.target), 0);
  const powerAll = doors.filter((d) => d.kind === 'power').reduce((n, d) => n + d.target, 0);
  const now = doors.find((d) => d.day === today);
  const open = doors.find((d) => d.n === openN);
  const left = open ? Math.max(0, open.target - open.got) : 0;
  const going = workouts.find((w) => w.end === null);
  // the plans to start a power door from: the smallest that's enough first, then the strongest of the rest
  const picks = useMemo(() => {
    const ps = plans.filter((r) => r.items.length).map((r) => ({ r, p: planPower(r, bw) }));
    const enough = ps.filter((x) => x.p >= left).sort((a, b) => a.p - b.p);
    const short = ps.filter((x) => x.p < left).sort((a, b) => b.p - a.p);
    return [...enough, ...short].slice(0, 4);
  }, [plans, bw, left]);

  const unit = (d: Door) => (d.kind === 'pushups' ? count(d.target, 'push-up', 'push-ups') : `${fmtPower(d.target)} ⚡`);
  /** Where a door stands, said aloud: its colour and its bar show it. */
  const stateOf = (d: Door) => {
    const name = { done: t('Done'), today: t('Today'), missed: t('Missed'), ahead: t('Still to come') }[d.state];
    if (d.state === 'done' || !d.got) return name;
    return `${name}, ${t('{done} done, {left} to go', { done: fmtPower(d.got), left: fmtPower(d.target - d.got) })}`;
  };
  const fail = () => toast(t('Couldn’t save the push-ups. Try again.'));
  /** The push-ups a door still needs, kept on its day (now for today's; midday for one you're catching up). */
  const tick = async (d: Door) => {
    const at = d.day === today ? Date.now() : parseKey(d.day).getTime() + 12 * 36e5;
    try {
      const w = await savePushups([d.target - d.got], at, at, bw);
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
    toast(now && now.kind === 'pushups' && now.got < now.target && now.got + n >= now.target ? t('Door {n} done!', { n: now.n }) : t('{count} saved', { count: count(n, 'push-up', 'push-ups') }));
  };
  /** Starts today's power workout, from a plan or empty, asking for what the door still needs, and goes to it. */
  const begin = async (d: Door, plan: (typeof plans)[number] | null) => {
    const need = Math.ceil(d.target - d.got);
    const ok = await startWorkout(
      plan ? { ...plan, target: Math.max(plan.target, need) } : { name: t('Advent: {n} December', { n: d.n }), icon: 'bolt', target: need, items: [] },
      bw,
    );
    if (ok) navigate('workout');
  };

  const head = (
    <div class="journal-top stats-top" style={{ '--sky': `var(--emo-${WORLD})` }}>
      <Sky world={WORLD} />
      <PageHead title={t('Workout Advent')} wheel world={WORLD} />
    </div>
  );
  if (!ready) return <div class="page wo-page av-page">{head}</div>;
  const doorOf = (d: Door) => (
    <button
      key={d.n}
      class={`av-door is-${d.state} is-${d.kind}`}
      disabled={d.state === 'ahead'}
      onClick={() => setOpenN(d.n)}
      aria-label={`${t('{n} December', { n: d.n })}: ${unit(d)}. ${stateOf(d)}`}
    >
      <span class="av-day">{d.state === 'done' ? <Icon name="check" size={14} stroke={2.5} /> : d.n}</span>
      {d.n === 24 && d.state !== 'done' && <Icon name="gift" size={16} class="av-gift" />}
      <span class="av-reps">{fmtPower(d.target)}</span>
      <span class="av-unit">{d.kind === 'pushups' ? t('reps') : <><Icon name="bolt" size={11} />{t('power')}</>}</span>
      {d.kind === 'power' && d.state !== 'done' && d.got > 0 && (
        <span class="av-got" aria-hidden="true"><span style={{ width: `${Math.min(1, d.got / d.target) * 100}%` }} /></span>
      )}
    </button>
  );
  return (
    <div class="page wo-page av-page">
      {head}

      <div class="av-home">
        <section class="card av-hero">
          <span class="av-snow" aria-hidden="true" />
          <Icon name="christmas-tree" size={120} stroke={1.25} class="av-tree" />
          <span class="av-label"><Icon name="snowflake" size={14} />{t('Christmas {year}', { year: adventYear(today) })}</span>
          <div class="av-big">
            <span class="av-big-n">{done}</span>
            <span class="av-big-of">{t('of 24 doors done')}</span>
          </div>
          <div class="av-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <span style={{ width: `${progress * 100}%` }} />
          </div>
          <span class="av-sub">
            {t('{done} of {total} push-ups', { done: reps.toLocaleString(LOCALE), total: repsAll.toLocaleString(LOCALE) })}
            {' · '}
            {t('{done} of {total} ⚡', { done: fmtPower(power), total: fmtPower(powerAll) })}
          </span>
          {done === 24 ? (
            <p class="av-line"><Icon name="gift" size={18} />{t('All 24 doors done. Merry Christmas!')}</p>
          ) : !now ? (
            <p class="av-line"><Icon name="gift" size={18} />{t('Merry Christmas! The calendar is back on 1 December.')}</p>
          ) : now.state === 'done' ? (
            <p class="av-line"><Icon name="circle-check" size={18} />{t('Today’s door is done. See you tomorrow!')}</p>
          ) : (
            <button class="btn av-go wo-wide" onClick={() => setOpenN(now.n)}>
              <Icon name={now.kind === 'power' ? 'bolt' : 'christmas-tree'} size={18} />
              {now.kind === 'power' ? t('Today: a {p} ⚡ workout', { p: fmtPower(now.target) }) : t('Today: {count}', { count: unit(now) })}
            </button>
          )}
        </section>

        <div class="av-doors">
          <section class="section">
            <h2 class="section-title"><Icon name="gymnastics" size={16} />{t('Push-ups')}</h2>
            <div class="av-grid">{doors.filter((d) => d.kind === 'pushups').map(doorOf)}</div>
          </section>
          <section class="section">
            <h2 class="section-title"><Icon name="bolt" size={16} />{t('Power workouts')}</h2>
            <div class="av-grid">{doors.filter((d) => d.kind === 'power').map(doorOf)}</div>
          </section>
        </div>
      </div>

      <Sheet open={!!open} onClose={() => setOpenN(null)} title={open && t('{n} December', { n: open.n })}>
        {open && open.kind === 'pushups' && (
          <div class="av-sheet">
            <span class="wo-tile big"><Icon name={open.state === 'done' ? 'circle-check' : 'christmas-tree'} size={26} /></span>
            <p class="av-sheet-n">{unit(open)}</p>
            {open.state === 'done' ? (
              <p class="muted">{t('Done: you did {count} that day.', { count: count(open.got, 'push-up', 'push-ups') })}</p>
            ) : (
              <>
                {open.got > 0 && <p class="muted">{t('{done} done, {left} to go', { done: open.got, left })}</p>}
                {open.state === 'missed' && <p class="muted">{t('Missed this one? Do them now and tick it off to catch up.')}</p>}
                {open.state === 'today' && !onComputer() && (
                  <button class="btn btn-primary wo-wide" onClick={() => (unlockSound(), setCounting(true))}>
                    <Icon name="camera" size={18} />
                    {t('Count with the camera')}
                  </button>
                )}
                <button class={`btn wo-wide ${open.state === 'today' && !onComputer() ? 'btn-quiet' : 'btn-primary'}`} onClick={() => tick(open)}>
                  <Icon name="check" size={18} />
                  {t('I did them')}
                </button>
              </>
            )}
          </div>
        )}
        {open && open.kind === 'power' && (
          <div class="av-sheet">
            <span class="wo-tile big"><Icon name={open.state === 'done' ? 'circle-check' : open.n === 24 ? 'gift' : 'bolt'} size={26} /></span>
            <p class="av-sheet-n">{t('A {p} ⚡ workout', { p: fmtPower(open.target) })}</p>
            {open.state === 'done' ? (
              <p class="muted">{t('Done: you earned {p} ⚡ that day.', { p: fmtPower(open.got) })}</p>
            ) : open.state === 'missed' ? (
              <p class="muted">{open.got > 0
                ? t('This day went by with {p} ⚡ of it.', { p: fmtPower(open.got) })
                : t('This day went by without a workout.')}</p>
            ) : (
              <>
                <p class="muted">{open.got > 0
                  ? t('{done} ⚡ done today, {left} ⚡ to go.', { done: fmtPower(open.got), left: fmtPower(left) })
                  : t('Earn it in one workout or a few: everything you finish today counts.')}</p>
                {going ? (
                  <button class="btn btn-primary wo-wide" onClick={() => navigate('workout')}>
                    <Icon name="barbell" size={18} />
                    {t('Back to your workout')}
                  </button>
                ) : (
                  <>
                    {picks.length > 0 && (
                      <div class="card list av-plans">
                        {picks.map(({ r, p }) => (
                          <button key={r.id} class={`list-row action av-plan${p >= left ? ' is-enough' : ''}`} onClick={() => begin(open, r)}>
                            <span class="av-plan-name">{planName(r)}</span>
                            <Power value={p} />
                            <Icon name={p >= left ? 'circle-check' : 'player-play'} size={18} />
                          </button>
                        ))}
                      </div>
                    )}
                    <button class={`btn wo-wide ${picks.length ? 'btn-quiet' : 'btn-primary'}`} onClick={() => begin(open, null)}>
                      <Icon name="plus" size={18} />
                      {t('Start an empty workout')}
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </Sheet>

      {counting && <PushupCounter onClose={() => setCounting(false)} onSave={counted} />}
    </div>
  );
}
