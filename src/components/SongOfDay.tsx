// The song of the day: one record from your collection for each day, picked by you (or by a roll of the dice), and
// the numbers on what you keep coming back to (the Media page's "Most picked" opens the ranking in a sheet). Its
// day picker is a sheet too, so that lives apart (useDayPick, DayPicker) where no frosted or clipped panel can trap it.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { addDays, dayLabel, todayKey, WEEKDAYS, weekday } from '../lib/dates';
import { hashOf, useColor } from '../lib/colors';
import { haptic } from '../lib/haptics';
import { usePaged } from '../lib/inView';
import { navigate, navigateAfterSheet } from '../lib/router';
import { blankSong, findSong, getSongs, pickSongOfDay, saveSong, songOfDay, toast, type Music, type Song } from '../lib/store';
import { nowPlaying } from '../lib/spotify';
import { syncPlaylists } from '../lib/playlistSync';
import { CountUp } from './charts';
import { Icon } from './icons';
import { MusicEmbed, MusicThing, musicSub } from './music';
import { SearchField } from './SearchField';
import { Sheet } from './Sheet';
import { noun, t } from '../lib/i18n';
import '../styles/sotd.css';

const STRIP = 14;
/** How many records the day picker draws at first, and then on each scroll toward its end. */
const PICKS_PAGE = 60;
/** How far down the ranking goes. */
const RANKED = 10;
/** Each place in the ranking takes its own feeling's colour. */
const RANK_COLORS = ['joy', 'love-connection', 'hope-interest', 'calm-safety', 'sadness', 'fear', 'anger'];

/** Days in a row with a song, ending today (or yesterday, while today is still open). */
export function streakOf(days: Set<string>, today: string) {
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) n++, (d = addDays(d, -1));
  return n;
}

/** The longest run of days in a row with a song. */
function bestRunOf(sorted: string[]) {
  let best = 0, run = 0;
  sorted.forEach((d, i) => {
    run = i && addDays(sorted[i - 1], 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

export interface DayPick {
  /** The day a song is being chosen for, while the picker is open. */
  picking: string | null;
  busy: boolean;
  open: (day: string) => void;
  close: () => void;
  pick: (s: Song | null, day: string) => Promise<void>;
}

/** Which day is being picked for, and the pick itself: shared by the card and its picker sheet. */
export function useDayPick(): DayPick {
  const [picking, setPicking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (s: Song | null, day: string) => {
    if (busy) return;
    setBusy(true);
    // what the day had, so clearing or changing it can be undone
    const was = songOfDay(getSongs(), day);
    try {
      await pickSongOfDay(s, day);
      haptic(14);
      setPicking(null);
      // one put in another's place can go back to it
      if (s) toast(day === todayKey() ? t('{title} is today’s song', { title: s.music.title }) : t('{title} is the song of {day}', { title: s.music.title, day: dayLabel(day) }), was && was.id !== s.id ? { label: t('Undo'), run: () => pickSongOfDay(was, day) } : undefined);
      else if (was) toast(day === todayKey() ? t('Today’s song cleared') : t('Song of {day} cleared', { day: dayLabel(day) }), { label: t('Undo'), run: () => pickSongOfDay(was, day) });
    } catch {
      toast(t('Couldn’t save this music. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return { picking, busy, open: (day) => setPicking(day), close: () => setPicking(null), pick };
}

/** Today's record on the sky, with the last two weeks of them underneath; tap a day to pick or change its song. */
export function SongOfDay({ songs, picker }: { songs: Song[]; picker: DayPick }) {
  const today = todayKey();
  const { busy, open, pick } = picker;
  const [on, setOn] = useState(false);
  const song = songOfDay(songs, today);
  const color = useColor(song?.music.image);
  useEffect(() => setOn(false), [song?.id]);

  const strip = useMemo(() => Array.from({ length: STRIP }, (_, i) => {
    const day = addDays(today, i - STRIP + 1);
    return { day, song: songOfDay(songs, day) };
  }), [songs, today]);
  const { streak, best } = useMemo(() => {
    const days = new Set(songs.flatMap((s) => s.days));
    return { streak: streakOf(days, today), best: bestRunOf([...days].sort()) };
  }, [songs, today]);

  // a few to choose from at a tap: what's on repeat, then the best rated, in an order that changes every day
  const ideas = useMemo(() => [...songs]
    .sort((a, b) => +b.repeat - +a.repeat || b.rating - a.rating || hashOf(today + a.id) - hashOf(today + b.id))
    .slice(0, 8), [songs, today]);

  // a roll of the dice: anything but yesterday's song, if there's a choice
  const surprise = () => {
    const yesterday = songOfDay(songs, addDays(today, -1));
    const fresh = songs.filter((s) => s !== yesterday && s !== song);
    const pool = fresh.length ? fresh : songs.filter((s) => s !== song);
    if (pool.length) void pick(pool[Math.floor(Math.random() * pool.length)], today);
  };

  return (
    <section class={`sotd${song ? ' is-picked' : ''}`} style={{ '--c': color ?? 'var(--emo-love-connection)' }}>
      <div class="sotd-aura" aria-hidden="true"><i /><i /><i /></div>
      <header class="sotd-head">
        <span class="sotd-kicker">
          <span class={`eq${on ? ' is-on' : ''}`} aria-hidden="true"><i /><i /><i /><i /></span>
          {t('Song of the day')}
        </span>
        {streak > 1 && <span class="sotd-streak" title={`${t('Days in a row')} · ${t('best streak')} ${best}`}><Icon name="flame" size={14} stroke={2} /> {streak}</span>}
        {song && (
          <span class="sotd-tools fade-arrive-soft">
            <button class="sotd-tool" onClick={() => open(today)} aria-label={t('Change')} title={t('Change')}><Icon name="refresh" size={16} /></button>
            <button class="sotd-tool" onClick={surprise} disabled={busy || songs.length < 2} aria-label={t('Shuffle')} title={t('Shuffle')}><Icon name="dice-5" size={16} /></button>
            <button class="sotd-tool" onClick={() => navigate('song/' + song.id)} aria-label={t('Open')} title={t('Open')}><Icon name="arrow-up-right" size={16} /></button>
          </span>
        )}
      </header>

      {song ? (
        <div class="sotd-now" key={song.id}>
          <button class={`sotd-main${on ? ' is-on' : ' is-repeat'}`} aria-expanded={on} onClick={() => setOn(!on)} aria-label={on ? t('Close the player for {title}', { title: song.music.title }) : t('Play {title}', { title: song.music.title })}>
            <MusicThing m={song.music} size={56} />
            <span class="sotd-text">
              <span class="sotd-title">{song.music.title}</span>
              <span class="sotd-sub">{musicSub(song.music)}</span>
              <span class="sotd-times">
                {song.days.length > 1 ? t('Song of the day {n} times', { n: song.days.length }) : t('First time as song of the day')}
              </span>
            </span>
            <span class="deck-button"><Icon name={on ? 'player-pause' : 'player-play'} size={18} stroke={2} /></span>
          </button>
          {on && <div class="sotd-player"><MusicEmbed m={song.music} /></div>}
        </div>
      ) : (
        <div class="sotd-empty fade-arrive-soft">
          <p class="sotd-ask">{t('What does today sound like?')}</p>
          <div class="sotd-ideas" role="list">
            {ideas.map((s, k) => (
              <button key={s.id} role="listitem" class="sotd-idea" style={{ '--k': k }} disabled={busy} onClick={() => pick(s, today)} aria-label={t('Make {title} today’s song', { title: s.music.title })}>
                <MusicThing m={s.music} size={34} />
                <span class="sotd-idea-title">{s.music.title}</span>
              </button>
            ))}
          </div>
          <div class="sotd-actions">
            <button class="btn btn-primary btn-s" onClick={surprise} disabled={busy}><Icon name="dice-5" size={16} /> {t('Surprise me')}</button>
            {songs.length > ideas.length && <button class="btn btn-quiet btn-s" onClick={() => open(today)}><Icon name="list" size={16} /> {t('Choose…')}</button>}
          </div>
        </div>
      )}

      {/* the last two weeks, a record for each day that had one */}
      <div class="sotd-strip" role="list" aria-label={t('The last two weeks')}>
        {strip.map(({ day, song: s }, i) => (
          <button
            key={day}
            role="listitem"
            class={`sotd-day${s ? ' has' : ''}${day === today ? ' is-today' : ''}`}
            style={{ '--i': i }}
            onClick={() => open(day)}
            aria-label={`${dayLabel(day)}: ${s ? s.music.title : t('no song yet')}`}
            title={`${dayLabel(day)}${s ? ' · ' + s.music.title : ''}`}
          >
            <span class="sotd-disc">{s?.music.image && <img src={s.music.image} alt="" loading="lazy" referrerpolicy="no-referrer" />}</span>
            <small>{WEEKDAYS[weekday(day)].slice(0, 1)}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Every record you keep, to make one the song of the day being picked. Put it beside the page's other sheets. */
export function DayPicker({ songs, picker }: { songs: Song[]; picker: DayPick }) {
  const { picking: day, busy, pick, close: closePicker } = picker;
  const [q, setQ] = useState('');
  const current = day ? songOfDay(songs, day) : null;
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return songs
      .filter((s) => words.every((w) => `${s.music.title} ${s.music.sub ?? ''}`.toLowerCase().includes(w)))
      .sort((a, b) => +(b.music.kind === 'track') - +(a.music.kind === 'track') || b.days.length - a.days.length);
  }, [songs, q]);
  const paged = usePaged(shown.length, PICKS_PAGE, `${day}|${q}`);
  // what's on in Spotify right now, offered first; and a check that songs just added to a synced playlist are in
  const [live, setLive] = useState<{ m: Music; playing: boolean } | null>(null);
  useEffect(() => {
    setLive(null);
    if (!day) return;
    let active = true;
    nowPlaying().then((now) => { if (active && now.current?.kind === 'track') setLive({ m: now.current, playing: !!now.playing }); }, () => {});
    void syncPlaylists();
    return () => { active = false; };
  }, [day]);
  const liveSong = live && findSong(songs, live.m);
  const pickLive = async () => {
    if (!live || !day || busy) return;
    setQ('');
    try {
      await pick(findSong(getSongs(), live.m) ?? await saveSong(blankSong(live.m)), day);
    } catch {
      toast(t('Couldn’t save this music. Try again.'));
    }
  };
  const close = () => {
    setQ('');
    closePicker();
  };
  const title = !day ? '' : day === todayKey() ? t('Today’s song') : t('Song of {day}', { day: dayLabel(day) });

  return (
    <Sheet
      open={!!day}
      onClose={close}
      title={title}
      tall
      footer={current && day ? <button class="btn btn-quiet danger" disabled={busy} onClick={() => { setQ(''); void pick(null, day); }}><Icon name="x" size={18} /> {t('Clear this day')}</button> : undefined}
    >
      <SearchField value={q} onInput={setQ} label={t('Search your music')} />
      {live && !q.trim() && (
        <div class="sotd-live fade-arrive-soft">
          <span class="section-label"><span class={`eq${live.playing ? ' is-on' : ''}`} aria-hidden="true"><i /><i /><i /><i /></span>{live.playing ? t('Playing now') : t('Paused')}</span>
          <button class="track" aria-pressed={!!liveSong && liveSong === current} disabled={busy} onClick={pickLive}>
            <span class="track-thing"><MusicThing m={live.m} size={38} /></span>
            <span class="track-main">
              <span class="track-title">{live.m.title}</span>
              <span class="track-sub">{musicSub(live.m)}</span>
            </span>
            {!!liveSong?.days.length && <span class="sotd-pick-count">×{liveSong.days.length}</span>}
          </button>
        </div>
      )}
      <div class="tracks sotd-picks fade-rows-soft">
        {shown.slice(0, paged.n).map((s) => (
          <button key={s.id} class="track" aria-pressed={s === current} disabled={busy} onClick={() => day && (setQ(''), void pick(s, day))}>
            <span class="track-thing"><MusicThing m={s.music} size={38} /></span>
            <span class="track-main">
              <span class="track-title">{s.music.title}</span>
              <span class="track-sub">{musicSub(s.music)}</span>
            </span>
            {s.days.length > 0 && <span class="sotd-pick-count">×{s.days.length}</span>}
          </button>
        ))}
        {paged.more && <div ref={paged.ref} class="feed-more" aria-hidden="true" />}
      </div>
      {!shown.length && (
        <div class="empty-note center">
          <p>{t('No music matches.')}</p>
          {q.trim() && <button class="btn btn-quiet" onClick={() => setQ('')}>{t('Clear search')}</button>}
        </div>
      )}
    </Sheet>
  );
}

/** The songs picked most often for the song of the day, longest-running first, and the runs of days behind them. */
export function usePicked(songs: Song[]) {
  const today = todayKey();
  return useMemo(() => {
    const ranked = songs.filter((s) => s.days.length).sort((a, b) => b.days.length - a.days.length || (b.days[b.days.length - 1] > a.days[a.days.length - 1] ? 1 : -1));
    const days = [...new Set(ranked.flatMap((s) => s.days))].sort();
    return { ranked, days: days.length, best: bestRunOf(days), streak: streakOf(new Set(days), today) };
  }, [songs, today]);
}
export type Picked = ReturnType<typeof usePicked>;

/** The ranking behind the Media page's "Most picked": four numbers, then the top ten as coloured bars. */
export function MostPickedSheet({ stats, open, onClose }: { stats: Picked; open: boolean; onClose: () => void }) {
  const { ranked } = stats;
  const top = ranked[0]?.days.length ?? 1;
  const tiles: [number, string, 'calendar' | 'vinyl' | 'flame' | 'trophy'][] = [
    [stats.days, noun(stats.days, 'day', 'days'), 'calendar'],
    [ranked.length, noun(ranked.length, 'song', 'songs'), 'vinyl'],
    [stats.streak, t('in a row now'), 'flame'],
    [stats.best, t('best streak'), 'trophy'],
  ];

  return (
    <Sheet open={open && ranked.length > 0} onClose={onClose} title={<span class="row gap-s"><Icon name="chart-bar" /> {t('Most picked')}</span>} label={t('Most picked')} tall>
      <div class="sotd-tiles">
        {tiles.map(([value, label, icon], i) => (
          <span class="stat" style={{ '--i': i }}>
            <span class="sotd-tile-n"><Icon name={icon} size={14} stroke={2} /><b><CountUp value={value} /></b></span>
            <small>{label}</small>
          </span>
        ))}
      </div>
      <ol class="sotd-rank">
        {ranked.slice(0, RANKED).map((s, i) => (
          <li key={s.id} style={{ '--i': i, '--t': `var(--emo-${RANK_COLORS[i % RANK_COLORS.length]})`, '--w': s.days.length / top }}>
            <button class="sotd-rank-row" onClick={() => { navigateAfterSheet('song/' + s.id); onClose(); }}>
              <span class={`sotd-place${i < 3 ? ' p' + (i + 1) : ''}`}>{i === 0 ? <Icon name="crown" size={12} stroke={2} /> : i + 1}</span>
              <MusicThing m={s.music} size={30} />
              <span class="sotd-rank-main">
                <span class="sotd-rank-title"><span>{s.music.title}</span><small>{musicSub(s.music)}</small></span>
                <span class="sotd-bar"><i /></span>
              </span>
              <span class="sotd-rank-n"><b>{s.days.length}</b><small>{noun(s.days.length, 'day', 'days')}</small></span>
            </button>
          </li>
        ))}
      </ol>
    </Sheet>
  );
}
