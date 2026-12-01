// The picker's filters: the body, front and back, to tap the muscles you want to work (data/anatomy.ts), and the
// equipment you have as tiles. Both say how many exercises each choice would leave, and both take any number at once.
import { useId } from 'preact/hooks';
import { ANATOMY, ANATOMY_VIEW, type Side } from '../../data/anatomy';
import { EQUIPS, type Equip, type Muscle } from '../../lib/fitness';
import { count, t } from '../../lib/i18n';
import { MuscleIcon } from '../BodyMap';
import { tipProps } from '../charts';
import { EQUIP_NAME, MUSCLE_NAME } from '../fitness';
import { Icon } from '../icons';
import { EquipGlyph } from './equipGlyphs';

/** The equipment tiles, the most common first. */
export const EQUIP_ORDER: Equip[] = ['body', 'dumbbell', 'barbell', 'machine', 'cable', 'kettlebell', 'bands', 'ezbar', 'medball', 'ball', 'foam', 'other'];
// every one of them, so a new kind can't go missing from the tiles
EQUIPS.forEach((e) => EQUIP_ORDER.includes(e) || EQUIP_ORDER.push(e));

/**
 * The body to pick muscles on. `picked` are filled in the page's colour; `counts` (exercises each would show) dims the
 * ones with none and goes in each muscle's tooltip. `height` is the figures' height in pixels.
 */
export function MusclePicker({ picked, onToggle, onClear, counts, height = 280 }: {
  picked: Muscle[]; onToggle: (m: Muscle) => void; onClear: () => void; counts: Record<Muscle, number>; height?: number;
}) {
  const id = useId();
  const width = Math.round((height * ANATOMY_VIEW.w) / ANATOMY_VIEW.h);
  const figure = (side: Side) => {
    const f = ANATOMY[side];
    const shade = `${id}-${side}`;
    const caption = side === 'front' ? t('Front view') : t('Back view');
    return (
      <figure class="mp-side" key={side}>
        <svg class="mp-fig" viewBox={`0 0 ${ANATOMY_VIEW.w} ${ANATOMY_VIEW.h}`} width={width} height={height} role="group" aria-label={caption}>
          <defs>
            {/* light from above on the left: a soft sheen there, a shadow down the other side */}
            <linearGradient id={shade} x1="0.15" y1="0" x2="0.85" y2="1">
              <stop offset="0" stop-color="#fff" stop-opacity="0.1" />
              <stop offset="0.5" stop-color="#fff" stop-opacity="0" />
              <stop offset="1" stop-color="#000" stop-opacity="0.14" />
            </linearGradient>
          </defs>
          <path class="mp-body" d={f.body} />
          <path class="mp-part" d={f.parts} />
          {f.muscles.map(([m, d]) => {
            const on = picked.includes(m);
            const n = counts[m] ?? 0;
            const label = `${MUSCLE_NAME[m]}: ${count(n, 'exercise', 'exercises')}`;
            const tip = () => <div class="tip-row"><b>{MUSCLE_NAME[m]}</b><span>{count(n, 'exercise', 'exercises')}</span></div>;
            return (
              <g
                key={m}
                class={`mp-m${on ? ' is-on' : ''}${n ? '' : ' is-empty'}`}
                {...tipProps(tip, label)}
                role="button"
                aria-pressed={on ? 'true' : 'false'}
                onClick={() => onToggle(m)}
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key !== 'Enter' && e.key !== ' ') return;
                  e.preventDefault();
                  onToggle(m);
                }}
              >
                <path d={d} />
              </g>
            );
          })}
          <path class="mp-shade" d={f.body} fill={`url(#${shade})`} />
          <path class="mp-lines" d={f.lines} />
        </svg>
        <figcaption class="mp-cap">{caption}</figcaption>
      </figure>
    );
  };

  return (
    <div class="mp">
      <div class="mp-figs">{figure('front')}{figure('back')}</div>
      <div class="mp-picked" aria-live="polite">
        {picked.length ? (
          <>
            {picked.map((m) => (
              <button key={m} class="chip mp-chip" onClick={() => onToggle(m)} aria-label={t('Remove {name}', { name: MUSCLE_NAME[m] })}>
                <MuscleIcon muscle={m} size={16} />
                {MUSCLE_NAME[m]}
                <Icon name="x" size={14} />
              </button>
            ))}
            {picked.length > 1 && <button class="chip mp-clear" onClick={onClear}>{t('Clear')}</button>}
          </>
        ) : (
          <p class="mp-hint">{t('Tap the muscles you want to work')}</p>
        )}
      </div>
    </div>
  );
}

/** The equipment as tiles: "any" or as many as you have, each with how many exercises it would show. */
export function EquipPicker({ equip, onToggle, onAny, counts, total }: {
  equip: Equip[]; onToggle: (e: Equip) => void; onAny: () => void; counts: Record<Equip, number>; total: number;
}) {
  const tile = (key: string, on: boolean, glyph: Equip | 'any', name: string, n: number, run: () => void) => (
    <button key={key} class={`eq-tile${n ? '' : ' is-empty'}`} aria-pressed={on} onClick={run} title={name}>
      <span class="eq-art"><EquipGlyph equip={glyph} size={26} /></span>
      <span class="eq-name">{name}</span>
      <span class="eq-n">{n}</span>
      {on && <span class="eq-check"><Icon name="check" size={12} stroke={3} /></span>}
    </button>
  );
  return (
    <div class="eq-grid" role="group" aria-label={t('Equipment')}>
      {tile('any', !equip.length, 'any', t('Any equipment'), total, onAny)}
      {EQUIP_ORDER.map((e) => tile(e, equip.includes(e), e, EQUIP_NAME[e], counts[e] ?? 0, () => onToggle(e)))}
    </div>
  );
}
