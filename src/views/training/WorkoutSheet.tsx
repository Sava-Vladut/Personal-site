import { useMemo, useRef, useState } from 'preact/hooks';
import { timeLabel } from '../../lib/dates';
import { applyForm, blankSet, fmtPower, historyOf, itemPower, MAX_SETS, setPower, setVolume, undone, workoutPower, type Routine, type Workout } from '../../lib/fitness';
import { deleteWorkout, saveRoutine, saveWorkout, toast, uid, useWorkouts } from '../../lib/store';
import { navigate } from '../../lib/router';
import { haptic } from '../../lib/haptics';
import type { Done } from '../../lib/trainingStats';
import { Sheet } from '../../components/Sheet';
import { CountUp } from '../../components/charts';
import { KIND_ICON, Power, TAG_NAME } from '../../components/fitness';
import { Icon } from '../../components/icons';
import { PowerGauge, Rolling } from '../../components/power';
import { count, t } from '../../lib/i18n';
import { FormSummary, pct } from '../../components/workout/Form';
import { SetRows } from '../../components/workout/SetRows';
import { itemActions } from '../../components/workout/shared';
import { Feel, fmtKg, fmtMins, setMark, setText, whenOf, WorkoutIcon } from './parts';

/** One workout, every exercise and set in it, and what can be done with it: keep it as a plan, or delete it (with Undo). */
export function WorkoutSheet({ d, records, onClose, onMove }: { d: Done | null; records: number; onClose: () => void; onMove: (id: string) => void }) {
  // the sheet slides away showing the workout it had
  const last = useRef(d);
  if (d) last.current = d;
  const shown = last.current;
  // the sets being put right: a copy, which only Save writes back
  const [draft, setDraft] = useState<Workout | null>(null);
  const editing = d && draft?.id === d.w.id ? draft : null;
  const close = () => {
    setDraft(null);
    onClose();
  };
  return (
    <Sheet
      open={!!d}
      onClose={close}
      tall
      class="tr-w-sheet"
      title={shown ? <span class="tr-sheet-title"><WorkoutIcon icon={shown.w.icon} /> {shown.w.name || t('Workout')}</span> : ''}
      label={shown?.w.name || t('Workout')}
      footer={shown && (editing
        ? <EditActions was={shown.w} draft={editing} onDone={() => setDraft(null)} />
        : <Actions d={shown} onClose={close} onEdit={() => setDraft(shown.w)} />)}
    >
      {editing && shown
        ? <EditSets w={editing} was={shown.w} update={(change) => setDraft((x) => (x?.id === shown.w.id ? change(x) : x)) /* not an Undo left over from correcting another one */} />
        : shown && <Body key={shown.w.id} d={shown} records={records} onMove={onMove} />}
    </Sheet>
  );
}

function Body({ d, records, onMove }: { d: Done; records: number; onMove: (id: string) => void }) {
  const { w } = d;
  const volume = w.items.reduce((sum, it) => sum + it.sets.reduce((a, s) => a + (s.done ? setVolume(it.move, s, w.bw, it.pair) : 0), 0), 0);
  const of = w.target > 0 ? t('of {n}', { n: fmtPower(w.target) }) : '';
  return (
    <div class="tr-sheet">
      <p class="tr-when"><Icon name="calendar" size={14} /> {whenOf(w.start)}{w.end && <>–{timeLabel(w.end)}</>} · {fmtMins(d.mins)}</p>

      {/* its ⚡ against what it asked for: the ring fills (and laps past the target) as the sheet opens */}
      <div class={w.target > 0 ? 'tr-goal has-gauge' : 'tr-goal'}>
        {w.target > 0 && (
          <PowerGauge value={d.power} target={w.target} size="m" label={`${fmtPower(d.power)} ⚡ ${of}`}>
            <b class="tr-goal-pct"><Rolling value={Math.round((d.power / w.target) * 100)} from={0} ms={900} format={(n) => `${Math.round(n)}%`} /></b>
          </PowerGauge>
        )}
        <div class="tr-goal-text">
          <span class="power tr-goal-n"><Icon name="bolt" size={20} /><Rolling value={d.power} from={0} ms={900} class="power-n" /></span>
          {w.target > 0 && <span class="tr-goal-of">{of}</span>}
          {w.target > 0 && (
            <span class={d.met ? 'tr-target met' : 'tr-target'}>
              <Icon name={d.met ? 'check' : 'x'} size={12} /> {d.met ? t('Target met') : t('{n} short', { n: fmtPower(w.target - d.power) })}
            </span>
          )}
        </div>
      </div>

      <div class="media-stats tr-figures">
        <span class="stat" style={{ '--i': 0 }}><b><CountUp value={d.sets} /></b><small>{t('Sets')}</small></span>
        <span class="stat" style={{ '--i': 1 }}><b>{volume > 0 ? <CountUp value={Math.round(volume)} /> : '—'}</b><small>{t('kg moved')}</small></span>
        <span class="stat" style={{ '--i': 2 }}><b>{fmtKg(w.bw)}</b><small>{t('Body weight')}</small></span>
        {w.feel > 0 && <span class="stat" style={{ '--i': 3 }}><b><Feel value={w.feel} size={20} /></b><small>{t('Felt')}</small></span>}
      </div>
      {records > 0 && <p class="tr-prs"><Icon name="trophy" size={14} /> {t('New personal bests in {n}', { n: count(records, 'exercise', 'exercises') })}</p>}

      <FormSummary w={w} />

      <ul class="tr-items">
        {w.items.map((it) => {
          let n = 0;
          return (
            <li class="tr-item">
              <button class="tr-item-head" onClick={() => onMove(it.move.id)}>
                <span class="tr-ico small"><Icon name={KIND_ICON[it.move.kind]} size={14} /></span>
                <span class="tr-item-name">{it.move.name}</span>
                <Power value={itemPower(it, w.bw)} size={12} />
              </button>
              <ol class="tr-sets">
                {it.sets.map((s) => {
                  if (!s.tag) n++;
                  return (
                    <li class={s.done ? '' : 'skipped'} title={s.done ? undefined : t('Not done')}>
                      <i class={s.tag ? `tr-mark ${s.tag}` : 'tr-mark'} title={TAG_NAME[s.tag]}>{setMark(s, n)}</i>
                      <span class="tr-set-text">{setText(it.move, s, it.pair)}</span>
                      <span class="tr-set-p">
                        {s.done ? `${fmtPower(setPower(it.move, s, w.bw, it.pair))} ⚡` : <Icon name="minus" size={12} />}
                        {s.done && s.boost && s.boost !== 1 ? <small class={s.boost > 1 ? 'wo-form-up' : 'wo-form-down'} title={t('Form')}> {pct(s.boost)}</small> : null}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </li>
          );
        })}
      </ul>

      {w.note.trim() && (
        <section class="tr-sheet-part">
          <h3 class="section-title"><Icon name="pencil" size={16} /> {t('Note')}</h3>
          <p class="tr-note-text">{w.note}</p>
        </section>
      )}
    </div>
  );
}

/**
 * A finished workout with its sets changed: its form is worked out again as it stood then, against the workouts before it
 * and with a set ticked now counted along with the last one ticked. Workouts from before sets were timed have no form,
 * and stay that way.
 */
function corrected(draft: Workout, was: Workout, all: Workout[]) {
  const last = Math.max(0, ...was.items.flatMap((it) => it.sets.map((s) => s.at ?? 0)));
  return last ? applyForm(draft, historyOf(all.filter((x) => x.start < was.start), was.id), last) : draft;
}

/** The workout's sets as they were filled in while it went on, to put a wrong number, tick or set right. */
function EditSets({ w, was, update }: { w: Workout; was: Workout; update: (change: (x: Workout) => Workout) => void }) {
  const all = useWorkouts();
  const act = itemActions<Workout>(w.items, update, new Map(), true);
  const power = useMemo(() => workoutPower(corrected(w, was, all)), [w, was, all]);
  return (
    <div class="tr-sheet tr-edit">
      <p class="tr-goal-of"><Icon name="bolt" size={14} /> {t('{p} ⚡ with these sets', { p: fmtPower(power) })}</p>
      {w.items.map((it, i) => (
        <section key={i} class="tr-item tr-edit-item">
          <h3 class="tr-item-name">{it.move.name}</h3>
          <SetRows item={it} bw={w.bw} live onSets={(sets) => act.setItem(i, { ...it, sets })} onRemove={(k) => act.removeSet(i, k)} />
          <button
            class="wo-add-set"
            disabled={it.sets.length >= MAX_SETS}
            // one that was done and not written down: the last one's numbers, already ticked
            onClick={() => act.setItem(i, { ...it, sets: [...it.sets, { ...blankSet(it.move.kind, it.sets.at(-1)), done: true }] })}
          >
            <Icon name="plus" size={16} />
            {t('Add set')}
          </button>
        </section>
      ))}
    </div>
  );
}

function EditActions({ was, draft, onDone }: { was: Workout; draft: Workout; onDone: () => void }) {
  const all = useWorkouts();
  const [saving, setSaving] = useState(false);
  const sets = draft.items.reduce((n, it) => n + it.sets.filter((s) => s.done).length, 0);
  const save = async () => {
    if (draft === was) return onDone();
    setSaving(true);
    try {
      await saveWorkout(corrected(draft, was, all));
      haptic(10);
      toast(t('Workout corrected'), { label: t('Undo'), run: () => saveWorkout(was) });
      onDone();
    } catch {
      toast(t('Couldn’t save the workout. Try again.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <button class="btn btn-quiet" onClick={onDone}>{t('Cancel')}</button>
      <button class="btn btn-primary" onClick={save} disabled={!sets || saving}><Icon name="check" size={18} /> {saving ? t('Saving…') : t('Save')}</button>
    </>
  );
}

function Actions({ d, onClose, onEdit }: { d: Done; onClose: () => void; onEdit: () => void }) {
  const [saving, setSaving] = useState(false);
  const { w } = d;
  const remove = async () => {
    haptic();
    onClose();
    const removed = await deleteWorkout(w.id);
    if (removed) toast(t('Workout deleted'), { label: t('Undo'), run: () => saveWorkout(removed) });
  };
  // a plan from it: the sets you did (all of an exercise's, when none were), to do again, asking for its power rounded up
  const plan = async () => {
    setSaving(true);
    const now = Date.now();
    const r: Routine = {
      id: uid(), name: w.name || t('Workout'), icon: w.icon, target: Math.ceil(d.power / 10) * 10, created: now, updated: now,
      items: w.items.map((it) => ({ ...it, sets: (it.sets.some((s) => s.done) ? it.sets.filter((s) => s.done) : it.sets).map(undone) })),
    };
    try {
      await saveRoutine(r);
      haptic();
      toast(t('Saved as a plan'), { label: t('Open'), run: () => navigate('workout?plan=' + r.id) });
    } catch {
      toast(t('Couldn’t save the plan. Try again.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <button class="btn btn-quiet danger" onClick={remove} aria-label={t('Delete workout')} title={t('Delete workout')}><Icon name="trash" size={18} /></button>
      <button class="btn btn-quiet" onClick={onEdit}><Icon name="pencil" size={18} /> {t('Edit')}</button>
      <button class="btn btn-quiet" onClick={plan} disabled={saving}><Icon name="copy-plus" size={18} /> {saving ? t('Saving…') : t('Save as plan')}</button>
    </>
  );
}
