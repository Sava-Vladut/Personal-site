// Finishing a workout: what it came to (the power against the target as a gauge drawing itself in, the time, the sets,
// any new records popping in), how it went and a note. Saving keeps only the sets that were done; a workout from a plan can hand today's numbers back to the plan,
// and one made up as it went can become a plan of its own.
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FormSummary } from './Form';
import { fmtPower, oneRepMax, setPower, undone, workoutPower, type Item, type Routine, type Workout } from '../../lib/fitness';
import { uid, useRoutines, useWorkouts } from '../../lib/store';
import { count, t } from '../../lib/i18n';
import { CountUp } from '../charts';
import { FEELS, Power } from '../fitness';
import { Icon, type UiName } from '../icons';
import { burst, PowerGauge, Rolling, still } from '../power';
import { Sheet } from '../Sheet';
import { itemParts, kgText, lastPlanWorkout, lastSets, span } from './shared';
import '../../styles/workout-live.css';

/** The exercises with only their done sets, and without the ones left empty. */
const keptItems = (items: Item[]) => items.map((it) => ({ ...it, sets: it.sets.filter((s) => s.done) })).filter((it) => it.sets.length);

interface Record { id: string; name: string; lift: boolean; now: number; was: number }

/**
 * What beat your best: for a lift, the heaviest single it points to (estimated from weight and reps); for anything else,
 * the strongest set in power. Only against workouts you've finished before, so a first time isn't a record yet, and
 * only sets ticked off count.
 */
function recordsOf(w: Workout, all: Workout[]) {
  const best = new Map<string, Record>();
  const value = (it: Item, s: Item['sets'][number], bw: number) => (it.move.kind === 'weight' ? oneRepMax(s.kg ?? 0, s.reps ?? 0) : setPower(it.move, s, bw, it.pair));
  for (const it of w.items) for (const s of it.sets) {
    if (!s.done) continue;
    const v = value(it, s, w.bw), b = best.get(it.move.id);
    if (!b || v > b.now) best.set(it.move.id, { id: it.move.id, name: it.move.name, lift: it.move.kind === 'weight', now: v, was: 0 });
  }
  for (const p of all) {
    if (p.id === w.id || p.end === null) continue;
    for (const it of p.items) {
      const b = best.get(it.move.id);
      if (b) for (const s of it.sets) if (s.done) b.was = Math.max(b.was, value(it, s, p.bw));
    }
  }
  return [...best.values()].filter((b) => b.was > 0 && b.now > b.was * 1.001);
}

/** A new plan from a workout: its done sets to aim for, asking for the power it came to, rounded up. */
function planOf(w: Workout, items: Item[], power: number): Routine {
  const now = Date.now();
  return {
    id: uid(), name: w.name, icon: w.icon, target: Math.ceil(power / 10) * 10, created: now, updated: now,
    items: items.map((it) => ({ ...it, sets: it.sets.map(undone) })),
  };
}

/** The plan with today's done sets in place of its own, exercise by exercise. */
function withToday(plan: Routine, items: Item[]): Routine {
  const used = new Set<number>();
  return {
    ...plan,
    items: plan.items.map((pi) => {
      const k = items.findIndex((it, j) => !used.has(j) && it.move.id === pi.move.id);
      if (k < 0) return pi;
      used.add(k);
      return { ...pi, sets: items[k].sets.map(undone) };
    }),
  };
}

export function FinishSheet({ open, w, onChange, onClose, onSave, onDiscard }: {
  open: boolean;
  w: Workout;
  /** How it went and the note go on the workout as they're given, so closing this to do one more set keeps them. */
  onChange: (x: Partial<Pick<Workout, 'feel' | 'note'>>) => void;
  onClose: () => void;
  onSave: (w: Workout, plan: Routine | null) => void;
  onDiscard: () => void;
}) {
  const all = useWorkouts();
  const plan = useRoutines().find((r) => r.id === w.plan) ?? null;
  const { feel, note } = w;
  const [toPlan, setToPlan] = useState(false);
  const [asPlan, setAsPlan] = useState(false);
  // it ended when Finish was tapped, not when the note was done
  const [end, setEnd] = useState(Date.now);
  useEffect(() => {
    if (!open) return;
    setToPlan(false);
    setAsPlan(false);
    setEnd(Date.now());
  }, [open]);

  const kept = useMemo(() => keptItems(w.items), [w.items]);
  const records = useMemo(() => (open ? recordsOf(w, all) : []), [open, w.items, all]);
  const power = workoutPower(w);
  const sets = kept.reduce((n, it) => n + it.sets.length, 0);
  const met = w.target > 0 && power >= w.target;
  const fromPlan = !!plan && kept.some((it) => plan.items.some((pi) => pi.move.id === it.move.id));
  // the gauge: against the target, or (with none) what every set would have come to; a notch where last time on this plan did
  const whole = useMemo(() => (open ? itemParts(w.items, w.bw, lastSets(all, w.id)).reduce((a, x) => a + x.p, 0) : 0), [open, w.items, all]);
  const lastTime = useMemo(() => {
    const l = open && w.plan ? lastPlanWorkout(all, w.plan) : undefined;
    return l ? workoutPower(l) : 0;
  }, [open, w.plan, all]);

  // met: sparks fly off the gauge once it has drawn itself in
  const gauge = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !met || still()) return;
    const timer = setTimeout(() => gauge.current && burst(gauge.current, { big: true }), 900);
    return () => clearTimeout(timer);
  }, [open]);

  const save = () => {
    const done = { ...w, items: kept, end, note: note.trim() };
    if (plan) return onSave(done, toPlan ? withToday(plan, kept) : null);
    // kept as a plan, the workout counts as done from it
    const made = asPlan ? planOf(w, kept, power) : null;
    onSave(made ? { ...done, plan: made.id } : done, made);
  };

  const tiles: [UiName, string, ComponentChildren][] = [
    ['stopwatch', t('Time'), <CountUp value={span(end - w.start)} />],
    ['check', t('Sets'), <CountUp value={sets} />],
  ];
  const of = w.target > 0 ? `/ ${fmtPower(w.target)} ⚡` : '⚡';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      tall
      title={t('Finish workout')}
      footer={
        <div class="row gap-s wo-wide">
          <button class="btn btn-quiet danger" onClick={onDiscard} aria-label={t('Discard workout')} title={t('Discard workout')}>
            <Icon name="trash" size={18} />
          </button>
          <button class="btn btn-primary grow" disabled={!sets} onClick={save}>
            <Icon name="check" size={18} />
            {t('Save workout')}
          </button>
        </div>
      }
    >
      <div class="wo-sum">
        <div ref={gauge} class="wo-live-sum-gauge">
          <PowerGauge value={power} target={w.target} scale={whole} ghost={lastTime} size="l" label={`${fmtPower(power)} ${of}`}>
            {met && <Icon name="trophy" size={24} />}
            <b class="wo-live-sum-n"><Rolling value={power} from={0} ms={900} /></b>
            <span class="wo-of">{of}</span>
          </PowerGauge>
        </div>
        {met ? (
          <div class="wo-met fade-arrive-soft">
            <span class="wo-tile big"><Icon name="trophy" size={24} /></span>
            <span><b>{t('Target met')}</b><span class="muted small">{t('{p} ⚡ over', { p: fmtPower(power - w.target) })}</span></span>
            <Icon name="confetti" size={24} />
          </div>
        ) : w.target > 0 && sets > 0 ? (
          <div class="wo-met is-short">
            <span class="wo-tile big"><Icon name="target" size={24} /></span>
            <span><b>{t('{p} ⚡ short of the target', { p: fmtPower(w.target - power) })}</b><span class="muted small">{t('Every set still counts.')}</span></span>
          </div>
        ) : null}

        <div class="wo-stats">
          {tiles.map(([icon, label, value]) => (
            <div key={icon} class="wo-stat">
              <span class="wo-stat-label"><Icon name={icon} size={14} />{label}</span>
              <span class="wo-stat-value">{value}</span>
            </div>
          ))}
        </div>
        <FormSummary w={w} />
        {!sets && <p class="empty-note">{t('Tick off at least one set to save it, or discard it.')}</p>}

        {records.length > 0 && (
          <section class="wo-sum-part">
            <h3 class="section-title"><Icon name="medal" size={16} />{count(records.length, 'new record', 'new records')}</h3>
            <div class="card list">
              {records.map((r, i) => (
                <div key={r.id} class="list-row wo-record" style={{ '--k': Math.min(i, 4) }}>
                  <span class="wo-record-name">{r.name}</span>
                  <span class="wo-record-v">
                    {r.lift ? <b title={t('Your heaviest single, estimated')}>{kgText(Math.round(r.now * 10) / 10)}</b> : <Power value={r.now} />}
                    <span class="muted small">{t('was {n}', { n: r.lift ? kgText(Math.round(r.was * 10) / 10) : fmtPower(r.was) })}</span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section class="wo-sum-part">
          <h3 class="section-title"><Icon name="mood-smile" size={16} />{t('How did it go?')}</h3>
          <div class="wo-feel" role="radiogroup" aria-label={t('How did it go?')}>
            {FEELS.slice(1).map(([icon, label], i) => (
              <button key={icon} role="radio" aria-checked={feel === i + 1} onClick={() => onChange({ feel: feel === i + 1 ? 0 : i + 1 })} aria-label={label} title={label}>
                <Icon name={icon} size={24} />
              </button>
            ))}
            <span class="wo-feel-label">{FEELS[feel][1]}</span>
          </div>
        </section>

        <label class="wo-sum-part">
          <span class="field-label row gap-s"><Icon name="pencil" size={16} />{t('Note')}</span>
          <textarea class="input" rows={3} maxLength={20_000} value={note} placeholder={t('What went well, what to change next time…')} onInput={(e) => onChange({ note: e.currentTarget.value })} />
        </label>

        {fromPlan && plan && (
          <label class="list-row card wo-to-plan">
            <span>
              <span class="row gap-s"><Icon name="rotate-clockwise" size={18} />{t('Update the plan with today’s numbers')}</span>
              <span class="muted small">{t('{name} starts from these weights and reps next time.', { name: plan.name.trim() || w.name })}</span>
            </span>
            <button type="button" class="switch" role="switch" aria-checked={toPlan} aria-label={t('Update the plan with today’s numbers')} onClick={() => setToPlan(!toPlan)} />
          </label>
        )}
        {!plan && sets > 0 && (
          <label class="list-row card wo-to-plan">
            <span>
              <span class="row gap-s"><Icon name="copy-plus" size={18} />{t('Keep it as a plan')}</span>
              <span class="muted small">{t('Start it again from Your plans, with these exercises, weights and reps.')}</span>
            </span>
            <button type="button" class="switch" role="switch" aria-checked={asPlan} aria-label={t('Keep it as a plan')} onClick={() => setAsPlan(!asPlan)} />
          </label>
        )}
      </div>
    </Sheet>
  );
}
