// A quick look at an exercise from the picker: its two pictures big, playing the move, what it's done with and what it
// works, and a button to add it — without the whole page of details (ExerciseInfo.tsx is a tap away).
import { useRef } from 'preact/hooks';
import { imageOf } from '../../lib/exercises';
import type { Move } from '../../lib/fitness';
import { t } from '../../lib/i18n';
import { MuscleIcon } from '../BodyMap';
import { EQUIP_NAME, MUSCLE_NAME } from '../fitness';
import { Icon } from '../icons';
import { Flipbook } from '../power';
import { Sheet } from '../Sheet';
import { EquipGlyph } from './equipGlyphs';

export function Peek({ move, onClose, onMore, action }: {
  move: Move | null; onClose: () => void; onMore: (m: Move) => void; action: { label: string; on?: boolean; run: (m: Move) => void };
}) {
  // the sheet slides away still showing the exercise it had
  const held = useRef<Move | null>(null);
  if (move) held.current = move;
  const m = held.current;
  const frames = m ? [imageOf(m, 0), imageOf(m, 1)].filter((x): x is string => !!x) : [];
  const alt = m ? [t('{name}: the start of the move', { name: m.name }), t('{name}: the end of the move', { name: m.name })] : [];

  return (
    <Sheet
      open={!!move}
      onClose={onClose}
      class="wo-peek-sheet"
      title={m?.name ?? ''}
      footer={m && (
        <div class="wo-peek-foot">
          <button class="btn btn-quiet" onClick={() => onMore(m)}>
            <Icon name="list-numbers" size={18} />
            {t('How to do it')}
          </button>
          <button class={`btn ${action.on ? 'btn-quiet' : 'btn-primary'}`} aria-pressed={action.on} onClick={() => action.run(m)}>
            <Icon name={action.on ? 'check' : 'plus'} size={18} />
            {action.on ? t('Added') : action.label}
          </button>
        </div>
      )}
    >
      {m && (
        <div class="wo-peek" key={m.id}>
          {frames.length ? (
            <Flipbook class="wo-peek-flip" frames={frames} alt={alt} runs={6} />
          ) : (
            <div class="wo-peek-none"><EquipGlyph equip={m.equip} size={48} /><span>{t('No pictures for this one.')}</span></div>
          )}
          <div class="wo-peek-facts">
            <span class="wo-fact"><EquipGlyph equip={m.equip} size={16} />{EQUIP_NAME[m.equip]}</span>
            {m.muscles.map((x) => <span key={x} class="wo-fact is-main"><MuscleIcon muscle={x} size={16} />{MUSCLE_NAME[x]}</span>)}
            {m.also.slice(0, 3).map((x) => <span key={x} class="wo-fact"><MuscleIcon muscle={x} size={16} />{MUSCLE_NAME[x]}</span>)}
          </div>
        </div>
      )}
    </Sheet>
  );
}
