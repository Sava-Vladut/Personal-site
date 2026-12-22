import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { EMOTION, FEELINGS, shortName } from '../data/emotions';
import { keyOf, todayKey } from '../lib/dates';
import { goBack, navigate } from '../lib/router';
import { blankEntry, deleteEntry, getPeople, saveEntry, toast, useEntries, useSettings, type Music } from '../lib/store';
import { nowPlaying } from '../lib/spotify';
import { streaks } from '../lib/stats';
import { addContext } from '../lib/weather';
import { IntensityPicker, WorldDetail, WorldGrid, trail } from '../components/emotion';
import { EmotionWheel } from '../components/EmotionWheel';
import { Sky } from '../components/Sky';
import { MentionText } from '../components/MentionText';
import { PageHead } from '../components/PageHead';
import { Icon, Sprite } from '../components/icons';
import { MusicThing } from '../components/music';
import { PeopleChips, PeopleSheet } from '../components/people';
import { CheckInRow } from './Journal';
import { useStatus } from '../lib/status';
import { t } from '../lib/i18n';
import '../styles/shared.css'; // .status-chip

const localInput = (ms: number) => {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

/** A check-in left half made, for when you come back to it: its words and people stay, the feeling for half an hour. */
interface Draft { picked: string | null; intensity: number; note: string; when: string | null; people: string[]; at: number }
let draft: Draft | null = null;
const FRESH = 30 * 60_000;

/** The feelings named last in check-ins, the newest first. */
const RECENT = 5;

export function Tracker({ query }: { query: URLSearchParams }) {
  const entries = useEntries();
  const { picker } = useSettings();
  const [core, setCore] = useState<string | null>(() => {
    const world = query.get('world');
    return world && EMOTION[world]?.depth === 0 ? world : null;
  });
  const [left] = useState(() => draft);
  // coming for a world (from the dex) is a new feeling, so the one left isn't picked again
  const again = !core && left && Date.now() - left.at < FRESH ? left : null;
  const [picked, setPicked] = useState<string | null>(again?.picked ?? null);
  const [intensity, setIntensity] = useState(again?.intensity ?? 3);
  const [note, setNote] = useState(left?.note ?? '');
  const [when, setWhen] = useState<string | null>(again?.when ?? null);
  // Checking in from a person's page tags them from the start.
  const tagged = () => { const pid = query.get('person'); return pid && getPeople().some((p) => p.id === pid) ? [pid] : []; };
  const [people, setPeople] = useState<string[]>(() => [...new Set([...(again || left?.note.trim() ? left!.people : []), ...tagged()])]);
  const [picking, setPicking] = useState(false);
  // what's playing on Spotify as you check in: it goes with the check-in unless you take it off
  const [song, setSong] = useState<Music | null>(null);
  const [saving, setSaving] = useState(false);
  const status = useStatus();
  const submitting = useRef(false);

  // what's on the card as the page is left; nothing once it's logged, or when all there is came with the link
  const now = useRef<Omit<Draft, 'at'> | null>(null);
  now.current = picked || note.trim() ? { picked, intensity, note, when, people } : null;
  useEffect(() => () => void (draft = now.current && { ...now.current, at: Date.now() }), []);

  const named = useMemo(() => new Set(entries.flatMap((e) => e.emotions).filter((id) => EMOTION[id]?.depth === 2)), [entries]);
  const today = todayKey();
  const todays = entries.filter((e) => e.kind === 'checkin' && e.date === today);
  // how many entries touch each emotion, counting a feeling toward its zone and world too
  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const e of entries) {
      const ids = new Set<string>();
      for (const id of e.emotions) {
        const parts = id.split('/');
        for (let i = 1; i <= parts.length; i++) ids.add(parts.slice(0, i).join('/'));
      }
      for (const id of ids) out[id] = (out[id] ?? 0) + 1;
    }
    return out;
  }, [entries]);
  const recent = useMemo(() => {
    const out = new Set<string>();
    for (const e of entries) {
      if (e.kind === 'checkin' && EMOTION[e.emotions[0]]) out.add(e.emotions[0]);
      if (out.size === RECENT) break;
    }
    return [...out];
  }, [entries]);
  const streak = useMemo(() => streaks(entries).current, [entries]);

  // Asked once a feeling is picked; quietly nothing when Spotify isn't connected or nothing is playing.
  const feeling = !!picked;
  useEffect(() => {
    setSong(null);
    if (!feeling) return;
    let active = true;
    nowPlaying().then((now) => { if (active && now.playing && now.current) setSong(now.current); }, () => {});
    return () => { active = false; };
  }, [feeling]);

  const reset = () => {
    setPicked(null);
    setCore(null);
    setIntensity(3);
    setNote('');
    setWhen(null);
    setPeople([]);
  };

  const log = async () => {
    if (!picked || !EMOTION[picked] || submitting.current) return;
    const time = when ? new Date(when).getTime() : Date.now();
    if (!Number.isFinite(time) || time > Date.now()) return toast(t('Choose a valid time that isn’t in the future.'));
    // a check-in moved to another time wasn't made to this song
    const music = song && when === null ? [song] : [];
    const e = { ...blankEntry('checkin'), emotions: [picked], intensity, text: note.trim(), people, music, time, date: keyOf(new Date(time)) };
    const fresh = EMOTION[picked].depth === 2 && !named.has(picked);
    submitting.current = true;
    setSaving(true);
    try {
      await saveEntry(e);
    } catch {
      toast(t('Couldn’t save this check-in. Try again.'));
      return;
    } finally {
      submitting.current = false;
      setSaving(false);
    }
    addContext(e);
    const name = EMOTION[picked].depth === 0 ? shortName(picked) : EMOTION[picked].name;
    toast(fresh ? t('New feeling named: {name} · {n} of {total}', { name, n: named.size + 1, total: FEELINGS.length }) : t('Logged: {name}', { name }), {
      label: t('Undo'),
      run: () => deleteEntry(e.id),
    });
    reset();
    // checked in from someone's page (or the list they were on): back to them
    if (tagged().length) {
      now.current = null; // the page goes before it's drawn empty
      return goBack('person/' + tagged()[0]);
    }
    scrollTo({ top: 0, behavior: 'smooth' });
  };

  const p = picked ? EMOTION[picked] : null;
  // the sky takes the colour of the world you're in, else the one you last checked in with today
  const mood = todays.find((e) => e.emotions.length);
  const world = p?.core ?? core ?? (mood ? EMOTION[mood.emotions[0]]?.core : null) ?? null;

  return (
    <div class="page">
      <div class="journal-top track-top" style={world ? { '--sky': `var(--emo-${world})` } : undefined}>
      <Sky world={world} />
      <PageHead title={t('How are you feeling?')} subtitle={t('Name it to tame it. Pick a world, then find the word.')} wheel world={world} />

      {p ? (
        <div class="card confirm" style={{ '--c': `var(--emo-${p.core})` }}>
          <div class="confirm-head">
            <span class="confirm-sprite"><Sprite core={p.core} size={26} /></span>
            <div class="grow">
              <div class="row gap-s">
                <h2 class="confirm-name">{p.depth === 0 ? EMOTION[p.core].name : p.name}</h2>
                {p.depth === 2 && !named.has(p.id) && <span class="badge">{t('New')}</span>}
              </div>
              {p.depth > 0 && <div class="confirm-path fade-arrive-soft">{trail(p.id)}</div>}
            </div>
            <button class="btn btn-quiet btn-s" onClick={() => setPicked(null)}>{t('Change')}</button>
          </div>
          <p class="definition">{p.def}</p>

          <IntensityPicker value={intensity} onChange={setIntensity} cores={[p.core]} />

          <div class="confirm-extra">
            <span class="field-label">{t('Add context')} <span class="muted">· {t('optional')}</span></span>
            <MentionText
              class="input confirm-note"
              rows={2}
              autosize={false}
              placeholder={t('What’s behind it? Type @ to tag someone, a book or a song')}
              value={note}
              onChange={setNote}
              onPerson={(p) => setPeople((ids) => (ids.includes(p.id) ? ids : [...ids, p.id]))}
              label={t('Note')}
            />
            <div class="meta confirm-people">
              <PeopleChips ids={people} onChange={setPeople} onAdd={() => setPicking(true)} />
              {song && when === null && (
                <span class="emo emo-md person-chip song-chip" title={t('Listening on Spotify')}>
                  <MusicThing m={song} size={20} />
                  <span class="emo-name">{song.title}</span>
                  <button class="emo-x" onClick={() => setSong(null)} aria-label={t('Remove {name}', { name: song.title })}>
                    <Icon name="x" size={14} />
                  </button>
                </span>
              )}
              {when === null ? (
                <button class="chip" onClick={() => setWhen(localInput(Date.now()))} aria-label={t('When: now. Change time')}>
                  <Icon name="clock" size={16} /> {t('Now')} <Icon name="chevron-down" size={14} />
                </button>
              ) : (
                <span class="row fade-arrive-soft">
                  <input class="input input-s confirm-when" type="datetime-local" value={when} max={localInput(Date.now())} onInput={(e) => setWhen(e.currentTarget.value)} aria-label={t('When')} />
                  <button class="icon-btn small" onClick={() => setWhen(null)} aria-label={t('Back to now')} title={t('Back to now')}><Icon name="x" size={16} /></button>
                </span>
              )}
            </div>
          </div>

          <button class="btn btn-primary block confirm-log" onClick={log} disabled={saving}>{saving ? t('Saving…') : t('Log feeling')}</button>
        </div>
      ) : picker === 'wheel' ? (
        <>
          <Recent ids={recent} onPick={setPicked} />
          <EmotionWheel focus={core} onFocus={setCore} onPick={setPicked} counts={counts} />
        </>
      ) : core ? (
        <div class="card pad-s">
          <WorldDetail core={core} onBack={() => setCore(null)} onPick={setPicked} />
        </div>
      ) : (
        <>
          <Recent ids={recent} onPick={setPicked} />
          <WorldGrid onSelect={setCore} />
        </>
      )}
      </div>

      <section class="section">
        <div class="row between">
          <h2 class="section-title">{t('Today')}</h2>
          <span class="row gap-s">
            {streak > 1 && <span class="muted small fade-arrive-soft">{t('{n}-day streak', { n: streak })}</span>}
            <button class={`chip status-chip${status?.token ? ' is-on' : ''}`} onClick={() => navigate('status')} aria-label={t('Public status')}>
              <Icon name="world" size={16} /> {status?.token ? t('Public') : t('Share status')}
            </button>
          </span>
        </div>
        {todays.length ? (
          <div class="entries fade-rows-soft">{todays.map((e) => <CheckInRow key={e.id} e={e} />)}</div>
        ) : (
          <p class="empty-note">{t('No check-ins yet today.')}</p>
        )}
      </section>

      <PeopleSheet open={picking} onClose={() => setPicking(false)} selected={people} onChange={setPeople} />

      <button class="card dex-link" onClick={() => navigate('stats?tab=dex')}>
        <div>
          <h2 class="section-title">{t('Feelings named')}</h2>
          <div class="muted small">{t('{n} of {total} found', { n: named.size, total: FEELINGS.length })}</div>
        </div>
        <div class="meter" aria-hidden="true"><i style={{ width: `${(named.size / FEELINGS.length) * 100}%` }} /></div>
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}

/** What you felt lately, one tap from the card: a feeling that keeps coming back shouldn't be looked up again. */
function Recent({ ids, onPick }: { ids: string[]; onPick: (id: string) => void }) {
  if (!ids.length) return null;
  return (
    <div class="track-recent">
      <h2 class="eyebrow">{t('Recent')}</h2>
      <div class="chips scroll-x">
        {ids.map((id) => (
          <button key={id} class="chip" onClick={() => onPick(id)}>
            <Sprite core={EMOTION[id].core} size={14} /> {EMOTION[id].depth === 0 ? shortName(id) : EMOTION[id].name}
          </button>
        ))}
      </div>
    </div>
  );
}
