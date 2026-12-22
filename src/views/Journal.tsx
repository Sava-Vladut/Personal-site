import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { memo } from 'preact/compat';
import { usePref } from '../lib/prefs';
import { EMOTION, coreOf, shortName } from '../data/emotions';
import { dayLabel, formatDate, isDateKey, keyOf, longToday, rangeLabel, shortDate, timeLabel, todayKey } from '../lib/dates';
import { keepOnLeave, kept, navigate } from '../lib/router';
import { getEntries, useBooks, useEntries, usePeople, useReady, toast, useSettings, useSongs, type Entry, type WebImage } from '../lib/store';
import { booksOf } from '../lib/books';
import { upcoming, whatsComing, whenLabel, type Upcoming } from '../lib/people';
import { bodyOf, itemsOf, plainText } from '../lib/body';
import { imageSrc } from '../lib/images';
import type { Photo } from '../lib/photos';
import { previewOf, stripMarkdown } from '../lib/markdown';
import { finderOf, foundIn, haystack, warmSearch, wordsOf } from '../lib/search';
import { useSearchKey } from '../lib/shortcuts';
import { dayMood } from '../lib/mood';
import { watchView } from '../lib/inView';
import { BookChip, BookCover } from '../components/books';
import { Calendar } from '../components/Calendar';
import { useHold } from '../components/EntryMenu';
import { Swipe } from '../components/Swipe';
import { EmotionChip } from '../components/emotion';
import { Sky } from '../components/Sky';
import { AsciiCloud } from '../components/cloud';
import { Threads, type Hue } from '../components/Threads';
import { CoverImg } from '../components/NoteDetails';
import { PhotoImg } from '../components/Photo';
import { PersonChip, usePeopleById } from '../components/people';
import { WeatherMark, weatherOf } from '../components/weather';
import { MiniMusic } from '../components/music';
import { DayPicker, SongOfDay, useDayPick, type DayPick } from '../components/SongOfDay';
import { PageHead } from '../components/PageHead';
import { SearchField } from '../components/SearchField';
import { WidgetEditor } from '../components/WidgetEditor';
import { Unfold } from '../components/Unfold';
import { RecapCard } from '../components/Recap';
import { Icon, NoteIcon, Sprite } from '../components/icons';
import '../styles/notes.css';
import '../styles/widgets.css';
import { usePoints } from '../lib/twitch';
import { useGlops } from '../lib/glops';
import { useCardWars } from '../lib/cardwars';
import { optionOf, shownIn, useWidgets, type WidgetLayout } from '../lib/widgets';
import type { WidgetId } from '../data/widgets';
import { count, LOCALE, t } from '../lib/i18n';
import { Notices, useNews, type News } from '../components/Notices';

/** How many days of the feed are drawn at first; scrolling near the end draws this many more. */
const DAYS_PAGE = 20;

/** What the feed can be narrowed to while searching. */
const ONLY = {
  note: [t('Notes'), (e: Entry) => e.kind === 'note'],
  checkin: [t('Check-ins'), (e: Entry) => e.kind === 'checkin'],
  highlighted: [t('Highlighted'), (e: Entry) => e.highlighted],
  pictures: [t('With pictures'), (e: Entry) => e.photos.length + e.images.length > 0],
  public: [t('Public'), (e: Entry) => !!e.share],
} satisfies Record<string, [string, (e: Entry) => boolean]>;
type Only = keyof typeof ONLY;
const ONLYS = Object.keys(ONLY) as Only[];

/** The feed as it's left for another page. */
interface Left { q: string; day: string | null; only: Only | null; upTo: number }
/** The day a link opens the journal on (#/?day=2026-12-24). */
const dayIn = (query?: URLSearchParams) => {
  const d = query?.get('day');
  return isDateKey(d) ? d : null;
};

export function Journal({ query }: { query?: URLSearchParams }) {
  const entries = useEntries();
  const people = usePeople();
  const ready = useReady();
  // back from a note, the feed is as it was left: the same search, the same day, as far down
  const [was] = useState(() => kept<Left>('journal'));
  const [q, setQ] = useState(was.q ?? '');
  const [searching, setSearching] = useState(!!was.q || !!was.only);
  const [only, setOnly] = useState<Only | null>(was.only ?? null);
  const [calOpen, setCalOpen] = usePref<boolean>('journal-calendar', false);
  const [day, setDay] = useState<string | null>(was.day !== undefined ? was.day : dayIn(query));
  const [editing, setEditing] = useState(false);
  const widgets = useWidgets();
  const compact = useSettings().density === 'compact';
  const picker = useDayPick();
  const news = useNews();

  const byDay = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of entries) {
      const list = m.get(e.date) ?? [];
      list.push(e);
      m.set(e.date, list);
    }
    return m;
  }, [entries]);

  // the notes are read for search while its bar unfolds, so the first key typed doesn't wait for all of them
  useEffect(() => (searching ? warmSearch(entries) : undefined), [searching, entries]);
  const shown = useMemo(() => {
    const words = wordsOf(q);
    const names = new Map(people.map((p) => [p.id, p.name.toLowerCase()]));
    return entries.filter((e) => {
      if (day && !(e.date === day || (e.dateEnd && e.date <= day && day <= e.dateEnd))) return false;
      if (only && !ONLY[only][1](e)) return false;
      if (words.length) {
        const hay = haystack(e);
        const who = e.people.length ? e.people.map((id) => names.get(id) ?? '').join(' ') : '';
        if (!words.every((w) => hay.includes(w) || who.includes(w))) return false;
      }
      return true;
    });
  }, [entries, people, q, day, only]);
  const find = useMemo(() => finderOf(q), [q]);
  // only the ones there's something for
  const onlys = useMemo(() => ONLYS.filter((k) => entries.some(ONLY[k][1])), [entries]);

  // a year's recap stands above everything, the newest year first; every highlighted note's thread runs into it
  const recaps = useMemo(() => shown.filter((e) => e.recap).sort((a, b) => b.recap! - a.recap!), [shown]);
  const pinned = useMemo(() => shown.filter((e) => e.pinned && !e.recap), [shown]);
  const groups = useMemo(() => {
    const out: [string, Entry[]][] = [];
    for (const e of shown) {
      if (e.pinned || e.recap) continue;
      const last = out[out.length - 1];
      if (last && last[0] === e.date) last[1].push(e);
      else out.push([e.date, [e]]);
    }
    return out;
  }, [shown]);

  // Only the newest days are drawn; the rest come in as you scroll toward them, so a long journal opens (and saves) quickly.
  const [upTo, setUpTo] = useState(Math.max(DAYS_PAGE, was.upTo ?? 0));
  const filter = useRef({ q, day, only });
  useEffect(() => {
    if (filter.current.q === q && filter.current.day === day && filter.current.only === only) return; // not as it comes back
    filter.current = { q, day, only };
    setUpTo(DAYS_PAGE);
  }, [q, day, only]);
  const now = useRef<Left>({ q, day, only, upTo });
  now.current = { q, day, only, upTo };
  useEffect(() => keepOnLeave(() => ({ journal: now.current })), []);
  // a link to a day from the journal itself (or back from one): the page stays, showing that day, or the feed as it was
  const opened = useRef(query);
  useEffect(() => {
    if (opened.current === query) return;
    opened.current = query;
    const k = kept<Left>('journal');
    const next = { q: k.q ?? '', only: k.only ?? null, day: k.day !== undefined ? k.day : dayIn(query) };
    filter.current = next;
    setQ(next.q);
    setOnly(next.only);
    setDay(next.day);
    setSearching(!!next.q || !!next.only);
    setUpTo(Math.max(DAYS_PAGE, k.upTo ?? 0));
    const y = history.state?.mmY ?? 0;
    requestAnimationFrame(() => scrollTo(0, y));
  }, [query]);
  // all the days again: the address stops naming one, so a reload doesn't bring it back
  useEffect(() => {
    if (!day && dayIn(query) && /[?&]day=/.test(location.hash)) history.replaceState(history.state, '', '#/');
  }, [day]);

  // the search field is put in as its bar unfolds: opened by hand it takes the cursor, come back to it doesn't
  const wantsFocus = useRef(false);
  const field = useRef<HTMLInputElement | null>(null);
  const fieldRef = useCallback((el: HTMLInputElement | null) => {
    field.current = el;
    if (el && wantsFocus.current) el.focus({ preventScroll: true });
    wantsFocus.current = false;
  }, []);
  const openSearch = () => {
    if (searching && field.current) return (field.current.focus(), field.current.select());
    wantsFocus.current = true;
    setSearching(true);
  };
  const closeSearch = () => {
    setSearching(false);
    setQ('');
    setOnly(null);
  };
  useSearchKey(openSearch);
  const hasMore = groups.length > upTo;
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = moreRef.current;
    if (!el) return;
    // a new observer after each page, so one that still leaves the end in reach draws the next page too
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setUpTo((n) => n + DAYS_PAGE), { rootMargin: '1500px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, upTo]);

  const filtering = !!q.trim() || !!day || !!only;
  // the sky takes the colour of the world you last checked in with today
  const today = todayKey();
  const mood = entries.find((e) => e.kind === 'checkin' && e.date === today && e.emotions.length);
  const world = (mood && coreOf(mood.emotions[0])?.id) || null;
  // once the feed has been laid out (and scrolled back to where it was left), days below the screen skip drawing until
  // they come near it (app.css). The days on screen or above it are marked to stay drawn: a guessed size there could
  // move what you're looking at.
  const pageRef = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const el of pageRef.current?.querySelectorAll('.day') ?? []) if (el.getBoundingClientRect().top < innerHeight) el.setAttribute('data-near', '');
      setSettled(true);
      feedSettled = true;
    }, 1000);
    return () => {
      clearTimeout(timer);
      feedSettled = false;
    };
  }, []);

  // what moves the highlighted notes' threads: which are shown, how many days are drawn, how they're laid out
  const lit = shown.filter((e) => e.highlighted && !e.recap).map((e) => e.id).join() + `|${recaps.map((e) => e.id + e.updated).join()}|${upTo}|${compact}|${searching}|${calOpen}|${q}`;
  // highlighted notes in days the feed hasn't drawn yet: their threads rise from its end
  const waiting = useMemo(() => groups.slice(upTo).flatMap(([, list]) => list.filter((e) => e.highlighted).map(hueOf)), [groups, upTo]);

  return (
    <div ref={pageRef} class="page" data-settled={settled ? '' : undefined}>
      <Threads page={pageRef} changes={lit} waiting={waiting} />
      {/* the day and the check-in, set apart from the notes below on a panel of their own */}
      <aside class="journal-side">
      <div class="journal-top" style={world ? { '--sky': `var(--emo-${world})` } : undefined}>
      <Sky world={world} />
      <PageHead
        title={longToday()}
        stack wheel world={world}
        actions={<>
          {/* searching and the calendar belong to the feed, so they live here; everywhere else is on the wheel */}
          <button class="icon-btn" aria-pressed={searching} aria-label={t('Search')} title={t('Search')} onClick={searching ? closeSearch : openSearch}>
            <Icon name="search" />
          </button>
          <button class="icon-btn" aria-pressed={calOpen} aria-label={t('Calendar')} title={t('Calendar')} onClick={() => { setCalOpen(!calOpen); if (calOpen) setDay(null); }}>
            <Icon name="calendar" />
          </button>
          <button class="icon-btn" aria-label={t('Edit the feed')} title={t('Edit the feed')} onClick={() => setEditing(true)}>
            <Icon name="layout-grid" />
          </button>
        </>}
      />

      <Unfold open={searching}>
        <SearchField value={q} onInput={setQ} inputRef={fieldRef} label={t('Search notes')} placeholder={t('Search notes, feelings, people, songs and books')} />
        {onlys.length > 1 && (
          <div class="chips scroll-x journal-only" role="group" aria-label={t('Show only')}>
            <button class="chip" aria-pressed={!only} onClick={() => setOnly(null)}>{t('All')}</button>
            {onlys.map((k) => <button key={k} class="chip" aria-pressed={only === k} onClick={() => setOnly(only === k ? null : k)}>{ONLY[k][0]}</button>)}
          </div>
        )}
        <p class="filter-note journal-found" role="status">{(q.trim() || only) && shown.length ? count(shown.length, 'entry', 'entries') : ''}</p>
      </Unfold>

      <Unfold open={calOpen}>
        <div class="card pad-s">
          <Calendar
            focus={day ?? todayKey()}
            isSelected={(k) => k === day}
            onPick={(k) => setDay(k === day ? null : k)}
            mark={(k) => {
              const list = byDay.get(k);
              if (!list) return null;
              const cores = [...new Set(list.flatMap((e) => e.emotions.map((id) => coreOf(id).id)))].slice(0, 3);
              return (
                <span class="cal-dots">
                  {cores.length ? cores.map((c) => <i style={{ background: `var(--emo-${c})` }} />) : <i />}
                </span>
              );
            }}
          />
        </div>
      </Unfold>

      {!filtering && (
        <div class="widgets">
          {shownIn(widgets, 'panel').map((id) => <Widget key={id} id={id} layout={widgets} entries={entries} byDay={byDay} onOpenDay={setDay} picker={picker} news={news} />)}
        </div>
      )}

      <Unfold open={!!day}>
        {day && (
          <div class="row between filter-note">
            <span>{t('Showing {day}', { day: rangeLabel(day, null) })}</span>
            <button class="link" onClick={() => setDay(null)}>{t('Show all days')}</button>
          </div>
        )}
      </Unfold>
      </div>
      {shownIn(widgets, 'side').map((id) => <Widget key={id} id={id} layout={widgets} entries={entries} byDay={byDay} onOpenDay={setDay} picker={picker} news={news} />)}
      </aside>
      <JournalSongPicker picker={picker} />
      {news.sheet}
      <WidgetEditor open={editing} onClose={() => setEditing(false)} />

      {ready && !entries.length && (
        <div class="empty">
          <h2 class="title-s">{t('Your journal is empty')}</h2>
          <p>{t('Write down what’s on your mind, or check in with how you feel right now.')}</p>
          <div class="row gap-s center">
            <button class="btn btn-primary" onClick={() => navigate('note/new')}><Icon name="pencil" size={18} /> {t('Write a note')}</button>
            <button class="btn btn-quiet" onClick={() => navigate('tracker')}>{t('Check in')}</button>
          </div>
        </div>
      )}
      {ready && !!entries.length && !shown.length && (
        <div class="empty-note center">
          <p>{day || only ? t('Nothing matches these filters.') : t('Nothing matches “{q}”.', { q: q.trim() })}</p>
          <button class="btn btn-quiet" onClick={() => { setQ(''); setDay(null); setOnly(null); }}>{day || only ? t('Clear filters') : t('Clear search')}</button>
        </div>
      )}

      {recaps.length > 0 && (
        <section class="day recap-section">
          <h2 class="day-label"><Icon name="sparkles" size={14} /> {t('Your year')}</h2>
          {recaps.map((e) => <RecapCard key={e.id} e={e} />)}
        </section>
      )}
      {pinned.length > 0 && (
        <Pinned list={pinned} compact={compact} find={find} />
      )}
      {groups.slice(0, upTo).map(([date, list]) => <Day key={date} date={date} list={list} compact={compact} find={find} />)}
      {hasMore && <div ref={moreRef} class="feed-more" aria-hidden="true" />}
    </div>
  );
}

/**
 * Whether the feed has been up a moment: days drawn after that (the next page as you scroll, a search or a day picked)
 * come up softly. The ones drawn with the page arrive with it, so they don't play twice.
 */
let feedSettled = false;
const useArrives = () => useState(() => (feedSettled ? 'fade-arrive-soft' : ''))[0];

/** One of the feed's widgets (data/widgets.ts), set up as the layout says. */
function Widget({ id, layout, entries, byDay, onOpenDay, picker, news }: {
  id: WidgetId; layout: WidgetLayout; entries: Entry[]; byDay: Map<string, Entry[]>; onOpenDay: (day: string) => void; picker: DayPick; news: News;
}) {
  switch (id) {
    case 'notices': return <Notices entries={entries} picker={picker} news={news} />;
    case 'on-this-day': return <OnThisDay byDay={byDay} onOpen={onOpenDay} />;
    case 'coming-up': return <ComingUp within={optionOf(layout, id, 'days')} max={optionOf(layout, id, 'max')} />;
    case 'reading': return <ReadingNow max={optionOf(layout, id, 'max')} />;
    case 'song': return <JournalSong picker={picker} />;
    case 'points': return <JournalPoints graph={!!optionOf(layout, id, 'graph')} />;
    case 'glops': return <JournalGlops graph={!!optionOf(layout, id, 'graph')} />;
    case 'cardwars': return <JournalCardWars graph={!!optionOf(layout, id, 'graph')} />;
  }
}

/** Sprites side by side shouldn't move in step: each waits a little, by when its entry was written. */
const stagger = (n: number) => n % 1300;

/**
 * One day of the journal, wearing its overall feeling: the world it leaned toward leads the label with a
 * line of what it was like, a ribbon under it holds the day's colours at the hours they were felt, and a
 * soft cloud of those colours drifts behind the entries while the day is on screen.
 */
type DayProps = { date: string; list: Entry[]; compact: boolean; find: RegExp | null };
/** A day is drawn again only when one of its entries changed: saving a note leaves every other entry the same object. */
const sameDay = (a: DayProps, b: DayProps) =>
  a.date === b.date && a.compact === b.compact && a.find === b.find && a.list.length === b.list.length && a.list.every((e, i) => e === b.list[i]);
const Day = memo(DayOf, sameDay);

function DayOf({ date, list, compact, find }: DayProps) {
  const mood = useMemo(() => dayMood(list), [list]);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    return el ? watchView(el, (on) => el.toggleAttribute('data-live', on)) : undefined;
  }, []);
  const style = mood ? { '--d1': `var(--emo-${mood.worlds[0]})`, '--d2': `var(--emo-${mood.worlds[1] ?? mood.worlds[0]})` } : undefined;
  const arrives = useArrives();
  return (
    <section ref={ref} class={`${mood ? 'day has-mood' : 'day'} ${arrives}`} style={style}>
      <h2 class="day-label">
        {mood && <Sprite core={mood.worlds[0]} size={12} idle="view" delay={stagger(+date.replace(/-/g, ''))} />}
        <span>{dayLabel(date)}</span>
        {mood && <AsciiCloud world={mood.worlds[0]} seed={stagger(+date.replace(/-/g, ''))} />}
        {mood && <span class="day-mood">{mood.word}</span>}
        {mood && <i class="day-ribbon" style={{ background: mood.ribbon }} aria-hidden="true" />}
      </h2>
      <Entries list={list} compact={compact} find={find} />
    </section>
  );
}

/** The pinned notes, under the date; the first pin makes it appear. */
function Pinned({ list, compact, find }: { list: Entry[]; compact: boolean; find: RegExp | null }) {
  const arrives = useArrives();
  return (
    <section class={`day pinned ${arrives}`}>
      <h2 class="day-label"><Icon name="pin" size={14} /> {t('Pinned')}</h2>
      <Entries list={list} compact={compact} find={find} dated />
    </section>
  );
}

type Item = { run: Entry[] } | { one: Entry };

function Entries({ list, compact, find, dated }: { list: Entry[]; compact: boolean; find: RegExp | null; dated?: boolean }) {
  const items: Item[] = [];
  for (const e of list) {
    const last = items[items.length - 1];
    // (found by a search, a check-in shows itself rather than folding in with others)
    if (e.kind !== 'checkin' || find) items.push({ one: e });
    else if (last && 'run' in last) last.run.push(e);
    else if (last && 'one' in last && last.one.kind === 'checkin') items[items.length - 1] = { run: [last.one, e] };
    else items.push({ one: e });
  }
  return (
    <div class={compact ? 'entries compact card' : 'entries'}>
      {items.map((it) =>
        'run' in it ? (
          <CheckInRun key={'run:' + it.run[0].id} list={it.run} />
        ) : (
          <Swipe key={it.one.id} e={it.one}>
            {it.one.kind === 'checkin' ? <CheckInRow e={it.one} find={find} /> : compact ? <NoteRow e={it.one} dated={dated} find={find} /> : <NoteCard e={it.one} dated={dated} find={find} />}
          </Swipe>
        ),
      )}
    </div>
  );
}

/** Words with what the search found marked in them. */
const marked = (text: string, find?: RegExp | null) =>
  // (split by a pattern in brackets: every second piece is a find)
  find ? text.split(find).map((s, i) => (i % 2 ? <mark key={i} class="found">{s}</mark> : s)) : text;

/** What of its text a found note shows; nothing when the find is in its first line, which already stands as its title. */
const bodyFind = (e: Entry, heading: string, find?: RegExp | null) =>
  find && (e.title.trim() || !find.test(heading)) ? foundIn(e, find) : '';

/** Back-to-back check-ins folded into one line; tap to unfold them. */
function CheckInRun({ list }: { list: Entry[] }) {
  const [open, setOpen] = useState(false);
  const worlds = [...new Set(list.flatMap((e) => e.emotions.slice(0, 1).map((id) => coreOf(id).id)))].slice(0, 4);
  const times = list.map((e) => e.time).sort();
  const span = times[0] === times[times.length - 1] ? timeLabel(times[0]) : `${timeLabel(times[0])} – ${timeLabel(times[times.length - 1])}`;
  return (
    <div class={open ? 'checkin-run open' : 'checkin-run'}>
      <button class="checkin checkin-fold" style={worlds.length ? { '--c': `var(--emo-${worlds[0]})` } : undefined} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="fold-sprites">{worlds.map((c, i) => <Sprite core={c} size={14} idle="view" delay={stagger(list[0].time) + i * 420} />)}</span>
        <span class="checkin-name">{count(list.length, 'check-in', 'check-ins')}</span>
        <span class="checkin-meta">{worlds.map((c) => shortName(c)).join(', ')}</span>
        <span class="checkin-time">{span}</span>
        <Icon name="chevron-down" size={14} />
      </button>
      <Unfold open={open}>{list.map((e) => <Swipe key={e.id} e={e}><CheckInRow e={e} /></Swipe>)}</Unfold>
    </div>
  );
}

/** True while the screen is wide enough for the desktop layout's right-hand column (desktop.css). */
function useWide() {
  const [wide, setWide] = useState(() => matchMedia('(min-width: 1280px)').matches);
  useEffect(() => {
    const q = matchMedia('(min-width: 1280px)');
    const on = () => setWide(q.matches);
    on();
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return wide;
}

/** Desktop only: today's song under the day's panel. Its day picker is a sheet, so it sits outside the panel (JournalSongPicker). */
function JournalSong({ picker }: { picker: DayPick }) {
  const songs = useSongs();
  const wide = useWide();
  return wide && songs.length ? <SongOfDay songs={songs} picker={picker} /> : null;
}

/** Desktop only: the channel points total under the song, a tap away from the full page. */
function JournalPoints({ graph }: { graph: boolean }) {
  const wide = useWide();
  const { data } = usePoints(wide);
  if (!wide || !data) return null;
  const { total, change, daily, channels } = data;
  const live = channels.filter((c) => c.live);
  const tail = daily.slice(-30);
  const known = tail.filter((v): v is number => v !== null);
  const lo = Math.min(...known), hi = Math.max(...known);
  const W = 120, H = 34;
  let d = '';
  tail.forEach((v, i) => {
    if (v === null) return;
    const px = (i / (tail.length - 1)) * W, py = H - 2 - ((v - lo) / (hi - lo || 1)) * (H - 4);
    d += `${d ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`;
  });
  return (
    <button class="tw-mini fade-arrive" onClick={() => navigate('twitch')} aria-label={t('Channel points')}>
      <span class="tw-mini-ico"><Icon name="brand-twitch" size={18} /></span>
      <span class="tw-mini-main">
        <small>{t('Channel points')}</small>
        <b>{total.toLocaleString(LOCALE)}</b>
        <span class="tw-mini-sub">
          {live.length > 0 && <span class="tw-live" aria-hidden="true" />}
          {live.length ? t('Watching {names} now', { names: live.map((c) => c.name).join(', ') }) : `${change.day > 0 ? '+' : ''}${change.day.toLocaleString(LOCALE)} ${t('today')}`}
        </span>
      </span>
      {graph && known.length > 1 && <svg class="tw-mini-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><path d={d} /></svg>}
      <Icon name="chevron-right" size={16} />
    </button>
  );
}

/** Desktop only: Global Ops is offline; its visitors in total and its last day as a line, a tap from its final stats. */
function JournalGlops({ graph }: { graph: boolean }) {
  const wide = useWide();
  const { data } = useGlops(wide);
  if (!wide || !data) return null;
  const { visitors, series, seriesMs } = data;
  const tail = series.slice(-Math.round(86_400_000 / seriesMs));
  const hi = Math.max(1, ...tail.map((p) => p[1]));
  const W = 120, H = 34;
  const d = tail.map((p, i) => `${i ? 'L' : 'M'}${((i / (tail.length - 1 || 1)) * W).toFixed(1)},${(H - 2 - (p[1] / hi) * (H - 4)).toFixed(1)}`).join('');
  return (
    <button class="tw-mini gl-mini fade-arrive" onClick={() => navigate('games?game=glops')} aria-label={t('Global Ops')}>
      <span class="tw-mini-ico is-art"><img src="/games/glops.webp" alt="" decoding="async" /></span>
      <span class="tw-mini-main">
        <small>{t('Global Ops')}</small>
        <b>{t('Offline')}</b>
        <span class="tw-mini-sub">{t('{n} visitors in total', { n: visitors.toLocaleString(LOCALE) })}</span>
      </span>
      {graph && tail.length > 1 && <svg class="tw-mini-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><path d={d} /></svg>}
      <Icon name="chevron-right" size={16} />
    </button>
  );
}

/** Desktop only: who has Card Wars open right now, who's in a match and the last day of it as a line, a tap from its page. */
function JournalCardWars({ graph }: { graph: boolean }) {
  const wide = useWide();
  const { data } = useCardWars(wide);
  if (!wide || !data) return null;
  const { online, totals, series, seriesMs } = data;
  const tail = series.slice(-Math.round(86_400_000 / seriesMs));
  const hi = Math.max(1, ...tail.map((p) => p[1]));
  const W = 120, H = 34;
  const d = tail.map((p, i) => `${i ? 'L' : 'M'}${((i / (tail.length - 1 || 1)) * W).toFixed(1)},${(H - 2 - (p[1] / hi) * (H - 4)).toFixed(1)}`).join('');
  return (
    <button class="tw-mini gl-mini cw-mini fade-arrive" onClick={() => navigate('games?game=cardwars')} aria-label={t('Card Wars')}>
      <span class="tw-mini-ico is-art"><img src="/games/cardwars.webp" alt="" decoding="async" /></span>
      <span class="tw-mini-main">
        <small>{t('Card Wars')}</small>
        <b>{online.total ? t('{n} online', { n: online.total }) : t('Nobody on')}</b>
        <span class="tw-mini-sub">
          {online.inMatch > 0 && <span class="tw-live" aria-hidden="true" />}
          {online.inMatch > 0 ? t('{n} in a match right now', { n: online.inMatch }) : t('{n} players so far', { n: totals.players.toLocaleString(LOCALE) })}
        </span>
      </span>
      {graph && tail.length > 1 && <svg class="tw-mini-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><path d={d} /></svg>}
      <Icon name="chevron-right" size={16} />
    </button>
  );
}

function JournalSongPicker({ picker }: { picker: DayPick }) {
  const songs = useSongs();
  return <DayPicker songs={songs} picker={picker} />;
}

/** This date a year (or more) ago: how it felt, and a tap away from what you wrote. With several years of it, the arrows go through them. */
function OnThisDay({ byDay, onOpen }: { byDay: Map<string, Entry[]>; onOpen: (day: string) => void }) {
  const today = todayKey();
  const dates = useMemo(() => [...byDay.keys()].filter((k) => k < today && k.slice(5) === today.slice(5)).sort().reverse(), [byDay, today]);
  const [back, setBack] = useState(0); // how many of those years back from the latest
  const at = Math.min(back, dates.length - 1);
  const date = dates[at];
  const list = date ? byDay.get(date)! : null;
  const mood = useMemo(() => (list ? dayMood(list) : null), [list]);
  if (!date || !list) return null;
  const years = +today.slice(0, 4) - +date.slice(0, 4);
  const note = list.find((e) => e.kind === 'note');
  const title = note ? previewOf(plainText(note.text), note.title).heading : '';
  const c = mood?.worlds[0];
  return (
    <div class="coming-up">
      <div class="coming-chip card on-this-day" style={c ? { '--c': `var(--emo-${c})` } : undefined}>
        <button class="coming-main" onClick={() => onOpen(date)}>
          <span class="coming-icon">{c ? <Sprite core={c} size={16} idle="view" /> : <Icon name="clock" size={18} />}</span>
          <span class="book-row-main">
            <span class="book-row-title">{years === 1 ? t('A year ago today') : t('{span} ago today', { span: count(years, 'year', 'years') })}</span>
            <span class="book-row-sub">{[mood?.word, title].filter(Boolean).join(' · ') || count(list.length, 'entry', 'entries')}</span>
          </span>
          {dates.length < 2 && <Icon name="chevron-right" size={16} />}
        </button>
        {dates.length > 1 && (
          <>
            <button class="icon-btn small" disabled={at === dates.length - 1} onClick={() => setBack(at + 1)} aria-label={t('Earlier year')} title={t('Earlier year')}><Icon name="chevron-left" size={16} /></button>
            <button class="icon-btn small" disabled={!at} onClick={() => setBack(at - 1)} aria-label={t('Later year')} title={t('Later year')}><Icon name="chevron-right" size={16} /></button>
          </>
        )}
      </div>
    </div>
  );
}

/** The books you're in the middle of, a tap away from their page or a note about them. */
const DISMISSED = 'mm-dates-seen';
const occurrence = (u: Upcoming) => `${u.person.id}:${u.date.id}:${keyOf(u.on)}`;
function seen(): string[] {
  try { const v = JSON.parse(localStorage.getItem(DISMISSED) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

/**
 * A gentle note about the birthdays and anniversaries of the next two weeks. Putting one away hides it until it
 * comes round again next year.
 */
function ComingUp({ within, max }: { within: number; max: number }) {
  const people = usePeople();
  const [hidden, setHidden] = useState(seen);
  // a put-away chip folds away first, then it's taken out
  const [leaving, setLeaving] = useState<string[]>([]);
  const list = upcoming(people, within).filter((u) => !hidden.includes(occurrence(u))).slice(0, max);
  if (!list.length) return null;
  const fold = (u: Upcoming) => {
    setLeaving((l) => [...l, occurrence(u)]);
    setTimeout(() => hide(u), 240);
  };
  const hide = (u: Upcoming) => {
    // only this year's ones are worth remembering; older ones have passed
    // (as kept, not as drawn: two put away together would lose the first)
    keep([...seen().filter((k) => k.slice(-10) >= todayKey()), occurrence(u)]);
    toast(t('Put away until next year'), { label: t('Undo'), run: () => {
      setLeaving((l) => l.filter((k) => k !== occurrence(u)));
      keep(seen().filter((k) => k !== occurrence(u)));
    } });
  };
  const keep = (next: string[]) => {
    try { localStorage.setItem(DISMISSED, JSON.stringify(next)); } catch {}
    setHidden(next);
  };
  return (
    <div class="coming-up" role="list" aria-label={t('Coming up')}>
      {list.map((u) => {
        const { what, years } = whatsComing(u);
        return (
          <div class={`unfold${leaving.includes(occurrence(u)) ? ' is-out' : ''}`} inert={leaving.includes(occurrence(u))} key={occurrence(u)} role="listitem"><div class="unfold-in">
          <div class={`coming-chip card${u.days === 0 ? ' is-today' : ''}`}>
            <button class="coming-main" onClick={() => navigate('person/' + u.person.id)}>
              <span class="coming-icon"><Icon name={u.date.kind === 'birthday' ? 'cake' : u.date.kind === 'anniversary' ? 'heart' : 'calendar-event'} size={18} /></span>
              <span class="book-row-main">
                <span class="book-row-title">{what}</span>
                <span class="book-row-sub">{[whenLabel(u.days), u.days > 1 ? formatDate(u.on, { weekday: 'short', day: 'numeric', month: 'short' }) : '', years].filter(Boolean).join(' · ')}</span>
              </span>
            </button>
            <button class="icon-btn small" onClick={() => fold(u)} aria-label={t('Put away until next time')} title={t('Put away')}>
              <Icon name="x" size={16} />
            </button>
          </div>
          </div></div>
        );
      })}
    </div>
  );
}

function ReadingNow({ max }: { max: number }) {
  const reading = useBooks().filter((b) => b.status === 'reading').slice(0, max || undefined);
  if (!reading.length) return null;
  return (
    <div class="reading-strip" role="list" aria-label={t('Reading now')}>
      {reading.map((b) => {
        const pct = b.pages && b.page ? Math.min(100, Math.round((b.page / b.pages) * 100)) : null;
        return (
          <div class="reading-chip card" role="listitem">
            <button class="reading-chip-main" onClick={() => navigate('book/' + b.id)}>
              <BookCover b={b} width={30} />
              <span class="book-row-main">
                <span class="book-row-title">{b.title.trim() || t('Untitled')}</span>
                <span class="book-row-sub">{pct !== null ? t('{pct}% read', { pct }) : t('Reading')}</span>
              </span>
            </button>
            <button class="icon-btn small" onClick={() => navigate('note/new?book=' + b.id)} aria-label={t('Write about {title}', { title: b.title })} title={t('Write about it')}>
              <Icon name="pencil" size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** A note's pictures for its card, in the order they come in its text (any not in it after). */
function picturesOf(e: Entry): ({ photo: Photo } | { image: WebImage })[] {
  const out: ({ photo: Photo } | { image: WebImage })[] = [];
  const photos = new Set<Photo>(), images = new Set<WebImage>();
  for (const it of bodyOf(e).media.flatMap(itemsOf)) {
    const photo = it.kind === 'photo' ? e.photos.find((p) => p.id === it.id) : undefined;
    const image = it.kind === 'image' ? e.images.find((i) => i.url === it.url) : undefined;
    if (photo && !photos.has(photo)) photos.add(photo), out.push({ photo });
    if (image && !images.has(image)) images.add(image), out.push({ image });
  }
  e.photos.forEach((photo) => photos.has(photo) || out.push({ photo }));
  e.images.forEach((image) => images.has(image) || out.push({ image }));
  return out;
}

/** What a card shows of a note's text, read once per version of the note (a saved note is a new object): a sync or a
 * saved person redraws every card, and reading each body again then made the journal catch. */
const cardText = new WeakMap<Entry, { heading: string; preview: string; pictures: ReturnType<typeof picturesOf> }>();
function cardOf(e: Entry) {
  let c = cardText.get(e);
  if (!c) cardText.set(e, (c = { ...previewOf(plainText(e.text), e.title, 560), pictures: picturesOf(e) }));
  return c;
}

/** How much a note has written in it, read once per version of the note. */
const sizes = new WeakMap<Entry, number>();
const sizeOf = (e: Entry) => {
  let n = sizes.get(e);
  if (n === undefined) sizes.set(e, (n = plainText(e.text).trim().length));
  return n;
};
/** Every written note's size, smallest first, once per version of the journal. */
const ranked = new WeakMap<Entry[], number[]>();
function sizesOf(all: Entry[]) {
  let r = ranked.get(all);
  if (!r) ranked.set(all, (r = all.filter((e) => e.kind === 'note').map(sizeOf).filter(Boolean).sort((a, b) => a - b)));
  return r;
}
/** How many lines of its text a card shows: from 3 for the shortest notes to 6 for the longest, by where the note falls
 * among everything else written (so it keeps up as the journal grows). A highlighted note always shows all 6. */
function linesOf(e: Entry) {
  if (e.highlighted) return 6;
  const all = sizesOf(getEntries()), n = sizeOf(e);
  let lo = 0, hi = all.length; // how many notes are shorter than this one
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (all[mid] < n) lo = mid + 1;
    else hi = mid;
  }
  return 3 + Math.round((lo / Math.max(1, all.length - 1)) * 3);
}

/** A highlighted note glows in its feelings' colours, or dawn's when it has none (lib/sky/look.ts). */
const DAWN = ['hope-interest', 'love-connection'];
const highlightOf = (worlds: string[]): Hue => {
  const [a, b] = worlds.length ? [worlds[0], worlds[1] ?? worlds[0]] : DAWN;
  return { '--h1': `var(--emo-${a})`, '--h2': `var(--emo-${b})` };
};
const worldsOf = (e: Entry) => [...new Set(e.emotions.map((id) => coreOf(id)?.id).filter(Boolean))] as string[];
const hueOf = (e: Entry) => highlightOf(worldsOf(e));
const skyOf = (worlds: string[]) => (worlds.length ? [worlds[0], worlds[1] ?? worlds[0], worlds[0]] : [...DAWN, DAWN[0]]);

/** How many squares a card's pictures take at most (the last one a +N when there are more). */
const THUMBS = 5;

/** `find`: what a search is looking for, marked in the card, which then shows the part of the note that has it. */
export function NoteCard({ e, dated, find }: { e: Entry; dated?: boolean; find?: RegExp | null }) {
  const byId = usePeopleById();
  const shelf = useBooks();
  const books = booksOf(e, shelf).map((id) => shelf.find((b) => b.id === id)!).filter(Boolean);
  const { heading, preview, pictures } = cardOf(e);
  const found = bodyFind(e, heading, find);
  const people = e.people.map((id) => byId.get(id)!).filter(Boolean);
  const hold = useHold(e, () => navigate('note/' + e.id));
  // every picture a small square at the card's foot, the first few, then how many more
  const strip = pictures.length;
  const shown = strip > THUMBS ? THUMBS - 1 : strip;
  const w = weatherOf(e);
  // the note's feelings drift through its card as a soft cloud, brighter the stronger they were
  const worlds = [...new Set(e.emotions.map((id) => coreOf(id)?.id).filter(Boolean))];
  const mood = worlds.length ? { '--c1': `var(--emo-${worlds[0]})`, '--c2': `var(--emo-${worlds[1] ?? worlds[0]})`, '--k': e.intensity, '--t': stagger(e.time) } : undefined;
  return (
    <button class={`note card${e.cover ? ' has-cover' : ''}${mood ? ' has-mood' : ''}${e.highlighted ? ' highlighted' : ''}`} style={{ ...mood, ...(e.highlighted && highlightOf(worlds)) }} {...hold}>
      {e.highlighted && <span class="note-sky" aria-hidden="true"><Sky worlds={skyOf(worlds)} letters={worlds[0]} small /></span>}
      {e.cover && <CoverImg cover={e.cover} class="note-cover" card />}
      <div class="note-top">
        {e.icon && <span class="note-icon"><NoteIcon id={e.icon} size={22} /></span>}
        <div class="note-main">
          <div class="note-title">{heading ? marked(heading, find) : t('Untitled')}</div>
          <div class="note-when">
            {e.dateEnd ? rangeLabel(e.date, e.dateEnd) : dated ? `${shortDate(e.date)} · ${timeLabel(e.time)}` : timeLabel(e.time)}
            {w && <> · <WeatherMark w={w} /></>}
          </div>
        </div>
      </div>
      {(found || preview) && <p class="note-text" style={{ '--lines': linesOf(e) }}>{marked(found || preview, find)}</p>}
      {(e.emotions.length > 0 || strip > 0 || e.music.length > 0 || people.length > 0 || books.length > 0 || !!e.place?.name || !!e.share) && (
        <div class="note-foot">
          <div class="note-emos">
            {e.emotions.map((id, i) => <EmotionChip id={id} size="sm" idle="view" delay={stagger(e.time) + i * 380} />)}
            {people.map((p) => <PersonChip p={p} size="sm" />)}
            {books.map((b) => <BookChip b={b} />)}
            {e.music.length > 0 && (
              <span class="note-music" title={e.music.map((m) => m.title).join(', ')}>
                <MiniMusic m={e.music[0]} /> <span>{e.music[0].title}</span>{e.music.length > 1 && ` +${e.music.length - 1}`}
              </span>
            )}
            {e.place?.name && (
              <span class="note-music" title={e.place.name}>
                <Icon name="map-pin" size={14} /> <span>{e.place.name}</span>
              </span>
            )}
            {e.share && (
              <span class="note-public" title={t('This note is public')}>
                <Icon name="world" size={14} /> <span>{t('Public')}</span>
              </span>
            )}
          </div>
          {strip > 0 && (
            <div class="note-imgs">
              {pictures.slice(0, shown).map((x) => ('photo' in x
                ? <PhotoImg key={x.photo.id} photo={x.photo} fit={false} card />
                : <img key={x.image.url} src={imageSrc(x.image, 'thumb')} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />))}
              {strip > shown && <span class="more">+{strip - shown}</span>}
            </div>
          )}
        </div>
      )}
    </button>
  );
}

/** A note as one line, for the compact journal. */
export function NoteRow({ e, dated, find }: { e: Entry; dated?: boolean; find?: RegExp | null }) {
  const { heading, preview } = previewOf(plainText(e.text), e.title, 120);
  const worlds = [...new Set(e.emotions.map((id) => coreOf(id).id))].slice(0, 3);
  const pictures = e.photos.length + e.images.length;
  const hold = useHold(e, () => navigate('note/' + e.id));
  return (
    <button class={`note-row${e.highlighted ? ' highlighted' : ''}`} style={e.highlighted ? highlightOf(worlds) : undefined} {...hold}>
      <span class="row-icon">{e.icon ? <NoteIcon id={e.icon} size={18} /> : <Icon name="notebook" size={18} />}</span>
      <span class="row-title">{heading ? marked(heading, find) : t('Untitled')}</span>
      <span class="row-text">{marked((bodyFind(e, heading, find) || preview).replace(/\n+/g, ' · '), find)}</span>
      <span class="row-marks">
        {worlds.map((c, i) => <Sprite core={c} size={12} idle="view" delay={stagger(e.time) + i * 380} />)}
        {pictures > 0 && <Icon name="photo" size={14} />}
        {e.music.length > 0 && <Icon name="music" size={14} />}
      </span>
      <span class="checkin-time">{dated ? shortDate(e.date) : timeLabel(e.time)}</span>
    </button>
  );
}

export function CheckInRow({ e, find }: { e: Entry; find?: RegExp | null }) {
  const byId = usePeopleById();
  const id = e.emotions[0];
  const em = id ? EMOTION[id] : null;
  const people = e.people.map((pid) => byId.get(pid)?.name).filter(Boolean);
  const hold = useHold(e, () => navigate('note/' + e.id));
  const w = weatherOf(e);
  return (
    <button class="checkin" style={em ? { '--c': `var(--emo-${em.core})`, '--k': e.intensity } : undefined} {...hold}>
      {em ? <Sprite core={em.core} size={16} idle="view" delay={stagger(e.time)} /> : <span />}
      <span class="checkin-name">{em ? (em.depth === 0 ? shortName(em.id) : em.name) : t('Check-in')}</span>
      <span class="checkin-meta">{marked([em && em.depth > 0 ? shortName(em.core) : '', people.length ? t('thinking of {names}', { names: people.join(', ') }) : '', e.music[0] ? t('listening to {title}', { title: e.music[0].title }) : '', (find && foundIn(e, find)) || stripMarkdown(plainText(e.text)).trim().slice(0, 60)].filter(Boolean).join(' · '), find)}</span>
      <span class="checkin-time">{w && <WeatherMark w={w} />}{timeLabel(e.time)}</span>
    </button>
  );
}
