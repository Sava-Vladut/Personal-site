// Finding exercises to add: search by name, muscle or equipment (lib/exercises.ts ranks what you've done and the common
// ones first), tap the muscles you want to work on a body seen front and back, and the equipment you have as tiles (any
// number of each; the equipment is remembered for next time), and pick as many exercises as you like. Each row shows the
// move's picture, playing on hover; tapping the picture opens a big preview. On a phone the body and the tiles fold
// away under two buttons; from 1024px they stand in a column beside the list.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { imageOf, popularOf, searchExercises } from '../../lib/exercises';
import { usePref } from '../../lib/prefs';
import { EQUIPS, MUSCLES, type Equip, type Move, type Muscle } from '../../lib/fitness';
import { count, t } from '../../lib/i18n';
import { MuscleIcon } from '../BodyMap';
import { EQUIP_NAME, KIND_ICON, MUSCLE_NAME } from '../fitness';
import { Icon } from '../icons';
import { useMedia } from '../power';
import { Sheet } from '../Sheet';
import { CreateMove } from './CreateMove';
import { ExerciseInfo } from './ExerciseInfo';
import { EquipGlyph } from './equipGlyphs';
import { EQUIP_ORDER, EquipPicker, MusclePicker } from './MusclePicker';
import { Peek } from './Peek';
import { PerUnit, useBodyWeight, useMoves, useUsedCounts } from './shared';
import '../../styles/picker.css';

/** Rows shown at once: the database has about 900, and a phone shouldn't lay them all out. */
const PAGE = 60;
/** How many of the ones you do most are shown. */
const MOST = 12;
type Tab = 'yours' | 'popular' | 'all';
type Panel = 'muscles' | 'equip' | null;

/** "Chest", "Chest +2", or "Any" with nothing picked. */
const summary = (names: string[]) => (names.length ? (names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0]) : t('Any'));

/**
 * The picker, a tall sheet. `single` picks one with a tap (swapping an exercise for another); otherwise each tap ticks one
 * and the button at the bottom adds them all.
 */
export function Picker({ open, onClose, onPick, single }: { open: boolean; onClose: () => void; onPick: (moves: Move[]) => void; single?: boolean }) {
  const { list, ready } = useMoves();
  const used = useUsedCounts();
  const bw = useBodyWeight();
  const wide = useMedia('(min-width: 1024px)');
  const [q, setQ] = useState('');
  const [muscles, setMuscles] = useState<Muscle[]>([]);
  // the equipment picked, kept as "body,dumbbell" (none: all of it)
  const [equipPref, setEquipPref] = usePref<string>('wo-pick-equip', '');
  const equip = useMemo(() => equipPref.split(',').filter((e): e is Equip => EQUIPS.includes(e as Equip)), [equipPref]);
  const setEquip = (list: Equip[]) => setEquipPref(EQUIP_ORDER.filter((e) => list.includes(e)).join(','));
  const toggleEquip = (e: Equip) => setEquip(equip.includes(e) ? equip.filter((x) => x !== e) : [...equip, e]);
  const toggleMuscle = (m: Muscle) => setMuscles((ms) => (ms.includes(m) ? ms.filter((x) => x !== m) : MUSCLES.filter((x) => x === m || ms.includes(x))));
  const [panel, setPanel] = useState<Panel>(null);
  const [picked, setPicked] = useState<Move[]>([]);
  const [limit, setLimit] = useState(PAGE);
  const [info, setInfo] = useState<Move | null>(null);
  const [peek, setPeek] = useState<Move | null>(null);
  const [tab, setTab] = useState<Tab>('popular');
  const [making, setMaking] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setMuscles([]);
    setPanel(null);
    setPicked([]);
    setTab(used.size ? 'yours' : 'popular');
  }, [open]);
  useEffect(() => setLimit(PAGE), [q, muscles, equipPref, open, tab]);

  const narrowed = !!(q.trim() || muscles.length || equip.length);
  const found = useMemo(() => searchExercises(list, { q, muscles, equip }, used), [list, q, muscles, equip, used]);
  // with nothing typed or picked, the list is in order of use already: the ones you've done head it
  const yours = useMemo(() => found.filter((m) => used.has(m.id)).slice(0, MOST), [found, used]);
  const popular = useMemo(() => popularOf(list), [list]);
  const shown = narrowed ? found : tab === 'yours' ? yours : tab === 'popular' ? popular : found;

  // what each choice would leave: a muscle under the equipment picked, a piece of equipment under the muscles picked
  const counts = useMemo(() => {
    const byMuscle = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;
    const byEquip = Object.fromEntries(EQUIPS.map((e) => [e, 0])) as Record<Equip, number>;
    let total = 0;
    for (const m of list) {
      if (!equip.length || equip.includes(m.equip)) m.muscles.forEach((x) => byMuscle[x]++);
      if (!muscles.length || m.muscles.some((x) => muscles.includes(x))) {
        byEquip[m.equip]++;
        total++;
      }
    }
    return { byMuscle, byEquip, total };
  }, [list, equip, muscles]);

  const isOn = (m: Move) => picked.some((x) => x.id === m.id);
  const toggle = (m: Move) => {
    if (single) {
      onPick([m]);
      onClose();
      return;
    }
    setPicked((p) => (p.some((x) => x.id === m.id) ? p.filter((x) => x.id !== m.id) : [...p, m]));
  };
  const clear = () => {
    setQ('');
    setMuscles([]);
    setEquip([]);
  };
  const tabs: [Tab, string][] = [...(used.size ? [['yours', t('Yours')] as [Tab, string]] : []), ['popular', t('Popular')], ['all', t('All')]];

  const musclePicker = (height: number) => (
    <MusclePicker picked={muscles} onToggle={toggleMuscle} onClear={() => setMuscles([])} counts={counts.byMuscle} height={height} />
  );
  const equipPicker = (
    <EquipPicker equip={equip} onToggle={toggleEquip} onAny={() => setEquip([])} counts={counts.byEquip} total={counts.total} />
  );

  const row = (m: Move) => {
    const on = !single && isOn(m);
    return (
      <div key={m.id} class={`wo-pick-row${on ? ' is-on' : ''}`}>
        <PickPic move={m} on={on} onOpen={() => setPeek(m)} />
        <button class="wo-pick-main" aria-pressed={single ? undefined : on} onClick={() => toggle(m)}>
          <span class="wo-pick-text">
            <span class="wo-pick-name">{m.name}</span>
            <span class="wo-meta">
              <EquipGlyph equip={m.equip} size={14} />
              {m.muscles[0] && <><MuscleIcon muscle={m.muscles[0]} size={14} /><span class="wo-meta-text">{MUSCLE_NAME[m.muscles[0]]}</span></>}
              {m.kind === 'weight' ? <span class="wo-per">{t('kg × reps')}</span> : <PerUnit move={m} bw={bw} />}
            </span>
          </span>
          {!single && <span class="wo-pick-tick" aria-hidden="true"><Icon name={on ? 'check' : 'plus'} size={16} stroke={on ? 2.5 : 2} /></span>}
        </button>
        <button class="icon-btn small" onClick={() => setInfo(m)} aria-label={t('About {name}', { name: m.name })} title={t('How to do it')}>
          <Icon name="info-circle" size={16} />
        </button>
      </div>
    );
  };

  const results = !ready ? (
    <GhostRows />
  ) : (
    <div class="wo-pick-found fade-arrive-soft" key={narrowed ? 'found' : tab}>
      {shown.length > 0 ? (
        <section class="wo-pick-part">
          {narrowed && (
            <h3 class="wo-label"><Icon name="filter" size={14} />{count(found.length, 'exercise', 'exercises')}</h3>
          )}
          <div class="wo-pick-list">{shown.slice(0, limit).map(row)}</div>
          {shown.length > limit && (
            <button class="btn btn-quiet wo-wide" onClick={() => setLimit(limit + PAGE)}>
              <Icon name="chevron-down" size={18} />
              {t('Show more')}
            </button>
          )}
        </section>
      ) : (
        <div class="empty-note">
          <p>{t('No exercise matches that.')}</p>
          <button class="btn btn-quiet" onClick={clear}><Icon name="x" size={18} />{t('Clear filters')}</button>
        </div>
      )}
      <button class="btn btn-quiet wo-wide wo-make-btn" onClick={() => setMaking(true)}>
        <Icon name="circle-plus" size={18} />
        {q.trim() ? t('Create “{name}”', { name: q.trim() }) : t('Create exercise')}
      </button>
    </div>
  );

  const filterButton = (key: Exclude<Panel, null>, icon: preact.ComponentChildren, label: string, value: string, set: boolean) => (
    <button
      class={`wo-filt${set ? ' is-set' : ''}`}
      aria-expanded={panel === key}
      aria-controls={`wo-pick-${key}`}
      onClick={() => setPanel(panel === key ? null : key)}
    >
      <span class="wo-filt-icon">{icon}</span>
      <span class="wo-filt-text">
        <small>{label}</small>
        <b>{value}</b>
      </span>
      <Icon name="chevron-down" size={16} class="wo-filt-chev" />
    </button>
  );

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        tall
        class="wo-pick-sheet"
        title={single ? t('Replace with') : t('Add exercises')}
        footer={!single && picked.length > 0 && (
          <button class="btn btn-primary wo-wide" onClick={() => (onPick(picked), onClose())}>
            <Icon name="plus" size={18} />
            {t('Add {n}', { n: count(picked.length, 'exercise', 'exercises') })}
          </button>
        )}
      >
        <div class="wo-pick">
          {wide && (
            <aside class="wo-pick-side" aria-label={t('Filters')}>
              <section>
                <h3 class="section-title"><Icon name="body-scan" size={16} />{t('Muscles')}</h3>
                {musclePicker(280)}
              </section>
              <section>
                <h3 class="section-title"><Icon name="barbell" size={16} />{t('Equipment')}</h3>
                {equipPicker}
              </section>
            </aside>
          )}
          <div class="wo-pick-col">
            <div class="wo-pick-search">
              <label class="search">
                <Icon name="search" size={18} />
                <input type="search" value={q} enterkeyhint="search" placeholder={t('Search exercises')} aria-label={t('Search exercises')} onInput={(e) => setQ(e.currentTarget.value)} />
              </label>
              {(muscles.length > 0 || equip.length > 0) && (
                <button class="icon-btn small" onClick={() => (setMuscles([]), setEquip([]))} aria-label={t('Clear filters')} title={t('Clear filters')}>
                  <Icon name="x" size={18} />
                </button>
              )}
            </div>
            {!wide && (
              <>
                <div class="wo-filts" role="group" aria-label={t('Filters')}>
                  {filterButton(
                    'muscles',
                    muscles.length ? <MuscleIcon muscle={muscles[0]} size={20} /> : <Icon name="body-scan" size={20} />,
                    t('Muscles'),
                    summary(muscles.map((m) => MUSCLE_NAME[m])),
                    muscles.length > 0,
                  )}
                  {filterButton(
                    'equip',
                    <EquipGlyph equip={equip[0] ?? 'any'} size={20} />,
                    t('Equipment'),
                    summary(equip.map((e) => EQUIP_NAME[e])),
                    equip.length > 0,
                  )}
                </div>
                {panel && (
                  <div class="wo-pick-panel" id={`wo-pick-${panel}`} key={panel}>
                    {panel === 'muscles' ? musclePicker(280) : equipPicker}
                    <button class="btn btn-quiet wo-wide wo-panel-done" onClick={() => setPanel(null)}>
                      <Icon name="chevron-up" size={18} />
                      {t('Show {n}', { n: count(narrowed ? found.length : list.length, 'exercise', 'exercises') })}
                    </button>
                  </div>
                )}
              </>
            )}
            {!narrowed && (
              <div class="seg wo-pick-tabs" role="tablist" aria-label={t('Exercises')}>
                {tabs.map(([k, label]) => (
                  <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>
                ))}
              </div>
            )}
            {results}
          </div>
        </div>
      </Sheet>
      <Peek
        move={peek}
        onClose={() => setPeek(null)}
        onMore={(m) => (setPeek(null), setInfo(m))}
        action={{ label: single ? t('Use this one') : t('Add'), on: !!peek && !single && isOn(peek), run: (m) => (toggle(m), single || setPeek(null)) }}
      />
      <ExerciseInfo
        move={info}
        onClose={() => setInfo(null)}
        action={info ? { label: single ? t('Use this one') : t('Add'), on: !single && isOn(info), run: () => (toggle(info), setInfo(null)) } : undefined}
      />
      <CreateMove open={making} name={q.trim()} onClose={() => setMaking(false)} onMade={(m) => (single ? toggle(m) : setPicked((p) => [...p, m]))} />
    </>
  );
}

/**
 * An exercise's picture in a row, 4:3 and big enough to see the move: on hover the end of the move fades in and out, so
 * it plays; a tap opens the preview. Without a picture, its kind's icon.
 */
function PickPic({ move, on, onOpen }: { move: Move; on: boolean; onOpen: () => void }) {
  const [play, setPlay] = useState(false);
  const [broken, setBroken] = useState(false);
  const first = imageOf(move, 0);
  const end = imageOf(move, 1);
  return (
    <button
      class="wo-pick-pic"
      onClick={onOpen}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setPlay(true)}
      onPointerLeave={() => setPlay(false)}
      aria-label={t('See {name}', { name: move.name })}
      title={t('See the move')}
    >
      <Icon name={KIND_ICON[move.kind]} size={22} />
      {first && !broken && <img src={first} alt="" loading="lazy" decoding="async" width={88} height={66} onError={() => setBroken(true)} />}
      {play && end && !broken && <img class="wo-pick-pic-end" src={end} alt="" decoding="async" width={88} height={66} onError={(e) => (e.currentTarget.hidden = true)} />}
      {first && !broken && <span class="wo-pick-zoom" aria-hidden="true"><Icon name="zoom-in" size={12} stroke={2.2} /></span>}
      {on && <span class="wo-pick-badge" aria-hidden="true"><Icon name="check" size={12} stroke={3} /></span>}
    </button>
  );
}

/** Rows still on their way: quiet shapes where they'll be. */
const GhostRows = () => (
  <div class="wo-pick-list" aria-hidden="true">
    {Array.from({ length: 6 }, (_, i) => (
      <span key={i} class="wo-ghost-row">
        <span class="ghost wo-ghost-thumb" />
        <span class="wo-ghost-lines"><span class="ghost" /><span class="ghost" /></span>
      </span>
    ))}
  </div>
);
