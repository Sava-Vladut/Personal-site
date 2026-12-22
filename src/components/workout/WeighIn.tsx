// Your body weight today: what body moves count from. One weigh-in a day (weighing again replaces it); past workouts keep
// the weight they were done at.
import { useEffect, useState } from 'preact/hooks';
import { MAX_BW, MIN_BW, weightOn, type WeighIn } from '../../lib/fitness';
import { deleteWeighIn, saveWeighIn, toast, uid, useWeighIns } from '../../lib/store';
import { dayLabel, todayKey } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { Icon } from '../icons';
import { Sheet } from '../Sheet';
import { NumInput, kgText, num } from './shared';

const STEPS = [-1, -0.1, 0.1, 1];
const fit = (kg: number) => Math.min(MAX_BW, Math.max(MIN_BW, Math.round(kg * 10) / 10));

export function WeighInSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const list = useWeighIns();
  const [kg, setKg] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // a past weigh-in being put right; without one it's today's
  const [fixing, setFixing] = useState<WeighIn | null>(null);
  useEffect(() => {
    if (!open) return;
    setFixing(null);
    setKg(weightOn(list, todayKey()));
  }, [open]);

  const ok = kg !== null && kg >= MIN_BW && kg <= MAX_BW;
  const save = async () => {
    if (!ok) return;
    const day = fixing?.day ?? todayKey(), was = list.find((w) => w.day === day), now = Date.now();
    setBusy(true);
    try {
      await saveWeighIn({ id: was?.id ?? uid(), day, kg: fit(kg), created: was?.created ?? now, updated: now });
      haptic(10);
      toast(t('Weight saved: {kg}', { kg: kgText(fit(kg)) }), was && fixing ? { label: t('Undo'), run: () => saveWeighIn(was) } : undefined);
      onClose();
    } catch {
      toast(t('Couldn’t save your weight. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const fix = (w: WeighIn) => {
    const on = fixing?.id !== w.id;
    setFixing(on ? w : null);
    setKg(on ? w.kg : weightOn(list, todayKey()));
  };
  const remove = async (w: WeighIn) => {
    if (fixing?.id === w.id) fix(w);
    haptic();
    try {
      const removed = await deleteWeighIn(w.id);
      if (removed) toast(t('Weigh-in deleted'), { label: t('Undo'), run: () => saveWeighIn(removed) });
    } catch {
      toast(t('Couldn’t save your weight. Try again.'));
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('Your weight')}
      footer={
        <button class="btn btn-primary wo-wide" onClick={save} disabled={!ok || busy}>
          <Icon name="check" size={18} />
          {busy ? t('Saving…') : fixing ? t('Save for {day}', { day: dayLabel(fixing.day) }) : t('Save for today')}
        </button>
      }
    >
      <div class="wo-weigh">
        <div class="wo-weigh-dial">
          {STEPS.slice(0, 2).map((d) => (
            <button key={d} class="wo-step" onClick={() => setKg(fit((kg ?? 0) + d))} aria-label={t('{n} kg less', { n: -d })} title={t('{n} kg less', { n: -d })}>
              −{num(-d)}
            </button>
          ))}
          <label class="wo-weigh-n">
            <Icon name="scale" size={20} />
            <NumInput class="wo-weigh-input" value={kg} onValue={setKg} label={t('Your weight in kilograms')} decimal max={MAX_BW} />
            <span class="wo-weigh-unit">{t('kg')}</span>
          </label>
          {STEPS.slice(2).map((d) => (
            <button key={d} class="wo-step" onClick={() => setKg(fit((kg ?? 0) + d))} aria-label={t('{n} kg more', { n: d })} title={t('{n} kg more', { n: d })}>
              +{num(d)}
            </button>
          ))}
        </div>
        <p class="muted small wo-sheet-note">
          <Icon name="body-scan" size={14} />
          {t('Body moves count from this weight. Past workouts keep the weight they were done at.')}
        </p>
        {list.length > 0 && (
          <section class="wo-sum-part">
            <h3 class="wo-label"><Icon name="history" size={14} />{t('Last weigh-ins')}</h3>
            <div class="card list">
              {list.slice(0, 5).map((w) => (
                <div key={w.id} class="wo-weigh-row">
                  <button class="list-row action" aria-pressed={fixing?.id === w.id} onClick={() => fix(w)} title={t('Change this weigh-in')}>
                    <span>{dayLabel(w.day)}</span>
                    <b>{kgText(w.kg)}</b>
                  </button>
                  <button class="icon-btn small" onClick={() => remove(w)} aria-label={t('Delete the weigh-in of {day}', { day: dayLabel(w.day) })} title={t('Delete')}>
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}
