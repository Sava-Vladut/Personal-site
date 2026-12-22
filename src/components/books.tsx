import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { coreOf } from '../data/emotions';
import { byline, progressOf, searchBooks, STATUS_LABEL, type FoundBook } from '../lib/books';
import { hashOf, isLight, useColor } from '../lib/colors';
import { todayKey } from '../lib/dates';
import { navigate } from '../lib/router';
import { blankBook, getBooks, saveBook, toast, useBooks, type Book, type BookStatus } from '../lib/store';
import { Icon } from './icons';
import { LoadError } from './LoadError';
import { SearchField } from './SearchField';
import { Sheet } from './Sheet';
import '../styles/objects.css';
import { count, t } from '../lib/i18n';

/** A cover that has come in stops being hidden: it fades up instead of popping in (`.art-fade`, books.css). */
export const artIn = (e: Event) => (e.currentTarget as HTMLElement).classList.add('is-in');

/** The book's cover, or a plain one with its title, tinted with the main feeling it left you with. */
export function BookCover({ b, width = 56 }: { b: Pick<Book, 'title' | 'cover'> & { emotions?: string[] }; width?: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const main = b.emotions?.[0] ? coreOf(b.emotions[0]).id : null;
  return (
    <span class={`book-cover${main ? ' tinted' : ''}`} style={{ width, '--c': main ? `var(--emo-${main})` : undefined }} aria-hidden="true">
      {b.cover && b.cover !== broken ? (
        <img class="art-fade" src={b.cover} alt="" loading="lazy" referrerpolicy="no-referrer" onLoad={artIn} onError={() => setBroken(b.cover)} />
      ) : (
        <span class="book-cover-title" style={{ fontSize: Math.max(8, Math.round(width / 7)) }}>{b.title.trim() || t('Untitled')}</span>
      )}
    </span>
  );
}

/** 1–5 stars. With `onChange`, tapping the current rating again clears it. */
export function Stars({ value, onChange, size = 16 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  if (!onChange)
    return (
      <span class="stars" role="img" aria-label={value ? t('{n} out of 5 stars', { n: value }) : t('Not rated')}>
        {[1, 2, 3, 4, 5].map((n) => <Icon name="star" size={size} class={n <= value ? 'on' : ''} />)}
      </span>
    );
  return (
    <span class="stars is-input" role="radiogroup" aria-label={t('Rating')}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button role="radio" aria-checked={value === n} aria-label={count(n, 'star', 'stars')} onClick={() => onChange(value === n ? 0 : n)}>
          <Icon name="star" size={size} class={n <= value ? 'on' : ''} />
        </button>
      ))}
    </span>
  );
}

/** A tagged book on a note card: tiny cover and title. */
export function BookChip({ b }: { b: Book }) {
  return (
    <span class="emo emo-sm book-chip">
      <BookCover b={b} width={12} />
      <span class="emo-name">{b.title.trim() || t('Untitled')}</span>
    </span>
  );
}

/** One book in a list: cover, title, author, and how it's going. */
export function BookRow({ b, onClick, end }: { b: Book; onClick: () => void; end?: preact.ComponentChildren }) {
  return (
    <button class="book-row" onClick={onClick}>
      <BookCover b={b} width={40} />
      <span class="book-row-main">
        <span class="book-row-title">{b.title.trim() || t('Untitled')}</span>
        <span class="book-row-sub">{byline(b) || STATUS_LABEL[b.status]}</span>
        {b.rating > 0 && <Stars value={b.rating} size={12} />}
      </span>
      <span class="track-end">{end}</span>
    </button>
  );
}

/* ---------- the shelf: books stand as spines ---------- */

// cloth for books without a cover to take a colour from
const CLOTH = ['#7a2e2e', '#1f3a5f', '#2f5d46', '#b8862b', '#e6dbc2', '#3a3836', '#2d6a6a', '#5b3a63', '#8a5a3c', '#a3473a'];

/** "Ursula K. Le Guin, …" → "GUI": the first three letters of the first author's surname, like a library's call number. */
const callNumber = (authors: string) =>
  (authors.split(',')[0].trim().split(/\s+/).pop() ?? '').normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();

/** A book standing on the shelf: its spine in the cover's colour, as wide as it's long, with its title down it. */
export function BookSpine({ b, k = 0 }: { b: Book; k?: number }) {
  const h = hashOf(b.id);
  const cloth = useColor(b.cover) ?? CLOTH[h % CLOTH.length];
  const width = b.pages ? Math.min(42, Math.max(24, Math.round(15 + b.pages / 20))) : 26 + ((h >> 5) % 10);
  const height = 158 + ((h >> 9) % 38);
  const code = callNumber(b.authors);
  const pct = progressOf(b);
  const label = [b.title.trim() || t('Untitled'), b.authors && t('by {authors}', { authors: b.authors }), STATUS_LABEL[b.status], pct !== null && t('{pct}% read', { pct }), b.rating && t('{n} of 5 stars', { n: b.rating })]
    .filter(Boolean).join(', ');
  return (
    <button
      class={`spine is-${b.status}${isLight(cloth) ? ' on-light' : ''}`}
      style={{ '--w': `${width}px`, '--h': `${height}px`, '--cloth': cloth, '--k': k }}
      onClick={() => navigate('book/' + b.id)}
      aria-label={label}
      title={[b.title, byline(b)].filter(Boolean).join(' — ')}
    >
      <span class="spine-band" />
      {b.rating > 0 && <span class="spine-dots" aria-hidden="true">{Array.from({ length: b.rating }, () => <i />)}</span>}
      <span class="spine-title" aria-hidden="true">{b.title.trim() || t('Untitled')}</span>
      <span class="spine-band" />
      {code && <span class="spine-label" aria-hidden="true">{code}</span>}
      {b.status === 'reading' && <span class="spine-mark" aria-hidden="true" />}
    </button>
  );
}

/** What moving a book to a shelf changes: the dates you'd otherwise fill in yourself, started when you begin and finished when you're done. */
export function shelfPatch(b: Book, s: BookStatus): Partial<Book> {
  const today = todayKey();
  const patch: Partial<Book> = { status: s };
  if (s === 'reading' && !b.started) patch.started = today;
  if (s === 'reading') patch.finished = null;
  if ((s === 'read' || s === 'dnf') && !b.finished) patch.finished = today;
  if (s === 'read' && b.pages) patch.page = b.pages;
  if (s === 'want') Object.assign(patch, { started: null, finished: null, page: null });
  return patch;
}

const pageNum = (v: string) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 100_000) : null;
};

/** How far in you are, from the list of what you're reading: the page you're on, or that you've finished it. */
export function PageSheet({ b, onClose }: { b: Book | null; onClose: () => void }) {
  // the sheet slides away showing the book it had
  const last = useRef(b);
  if (b) last.current = b;
  const book = last.current;
  const [page, setPage] = useState('');
  const [pages, setPages] = useState('');
  useEffect(() => {
    if (!b) return;
    setPage(b.page ? String(b.page) : '');
    setPages(b.pages ? String(b.pages) : '');
  }, [b?.id]);

  const keep = async (patch: Partial<Book>, done: (before: Book) => void) => {
    // the book as it is now: it may have changed since the sheet opened (another tab, a sync)
    const now = book && getBooks().find((x) => x.id === book.id);
    if (!now) return onClose();
    try {
      await saveBook({ ...now, ...patch });
      onClose();
      done(now);
    } catch {
      toast(t('Couldn’t save this book. Try again.'));
    }
  };
  const save = (e: Event) => {
    e.preventDefault();
    void keep({ page: pageNum(page), pages: pageNum(pages) }, () => {});
  };
  const finish = () => book && keep({ ...shelfPatch({ ...book, pages: pageNum(pages) }, 'read'), pages: pageNum(pages) }, (before) =>
    toast(before.title.trim() ? t('Finished {title}!', { title: before.title.trim() }) : t('Finished it!'), { label: t('Undo'), run: () => saveBook(before) }));

  return (
    <Sheet
      open={!!b}
      onClose={onClose}
      title={book?.title.trim() || t('Untitled')}
      footer={
        <>
          <button class="btn btn-quiet" type="button" onClick={finish}><Icon name="check" size={18} /> {t('Finished')}</button>
          <button class="btn btn-primary grow" type="submit" form="page-form">{t('Save')}</button>
        </>
      }
    >
      <form id="page-form" class="page-form" onSubmit={save}>
        <label>
          <span class="field-label">{t('Current page')}</span>
          <input class="input" type="number" inputMode="numeric" min={0} autofocus value={page} onInput={(e) => setPage(e.currentTarget.value)} />
        </label>
        <label>
          <span class="field-label">{t('Pages')}</span>
          <input class="input" type="number" inputMode="numeric" min={1} value={pages} onInput={(e) => setPages(e.currentTarget.value)} />
        </label>
      </form>
    </Sheet>
  );
}

const sameWork = (b: Book, f: FoundBook) => b.olid === f.olid || (b.title.trim().toLowerCase() === f.title.toLowerCase() && b.authors === f.authors);

/**
 * Find a book: your shelf first, then Open Library, or add it by hand. A book picked from Open Library joins the
 * shelf (as `status`) before `onPick` gets it, so whatever picked it has a book to point to.
 */
export function BookSheet({ open, onClose, onPick, title = t('Add a book'), status = 'want' }: {
  open: boolean;
  onClose: () => void;
  onPick: (b: Book) => void;
  title?: string;
  status?: BookStatus;
}) {
  const shelf = useBooks();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<FoundBook[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const req = useRef(0);
  const needle = q.trim();

  const load = async (p: number) => {
    const n = ++req.current;
    setBusy(true);
    setError('');
    try {
      const r = await searchBooks(needle, p);
      if (n !== req.current) return;
      setFound((f) => (p === 1 ? r.items : [...f, ...r.items]));
      setMore(r.more);
      setPage(p);
    } catch (e) {
      if (n === req.current) setError((e as Error).message);
    }
    if (n === req.current) setBusy(false);
  };

  useEffect(() => {
    req.current++;
    setFound([]);
    setMore(false);
    setError('');
    setBusy(false);
    if (!open || needle.length < 2) return;
    const timer = setTimeout(() => load(1), 400);
    return () => {
      clearTimeout(timer);
      req.current++;
    };
  }, [needle, open]);

  const words = needle.toLowerCase().split(/\s+/).filter(Boolean);
  const mine = useMemo(
    () => shelf
      .filter((b) => words.every((w) => `${b.title} ${b.authors}`.toLowerCase().includes(w)))
      .sort((a, b) => b.updated - a.updated)
      .slice(0, words.length ? 20 : 8),
    [shelf, needle],
  );

  const close = () => {
    setQ('');
    onClose();
  };
  const pick = (b: Book) => {
    setQ('');
    onPick(b);
  };
  const pickFound = async (f: FoundBook) => {
    const have = getBooks().find((b) => sameWork(b, f));
    pick(have ?? (await saveBook(blankBook({ ...f, status, started: status === 'reading' ? todayKey() : null }))));
  };
  const byHand = async () => pick(await saveBook(blankBook({ title: needle.slice(0, 300), status, started: status === 'reading' ? todayKey() : null })));

  return (
    <Sheet open={open} onClose={close} title={title} tall>
      <SearchField value={q} onInput={setQ} label={t('Find a book')} placeholder={t('Title, author or ISBN')} autoFocus />
      {mine.length > 0 && (
        <>
          <div class="section-label book-sheet-label fade-arrive-soft">{words.length ? t('On your shelf') : t('Recent on your shelf')}</div>
          <div class="book-rows fade-rows-soft">{mine.map((b) => <BookRow key={b.id} b={b} onClick={() => pick(b)} />)}</div>
        </>
      )}
      {needle.length >= 2 && (
        <>
          <div class="section-label book-sheet-label fade-arrive-soft">{t('From Open Library')}</div>
          <div class="book-rows fade-rows">
            {found.map((f) => {
              const have = shelf.find((b) => sameWork(b, f));
              return (
                <button key={f.olid} class="book-row" onClick={() => pickFound(f)}>
                  <BookCover b={f} width={40} />
                  <span class="book-row-main">
                    <span class="book-row-title">{f.title}</span>
                    <span class="book-row-sub">{[byline(f), f.pages ? count(f.pages, 'page', 'pages') : ''].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span class="track-end">{have ? <span class="muted small">{STATUS_LABEL[have.status]}</span> : <Icon name="plus" size={18} />}</span>
                </button>
              );
            })}
          </div>
          {busy && <p class="hint center fade-arrive-soft">{t('Searching…')}</p>}
          {error && <LoadError text={error} onRetry={() => load(found.length ? page + 1 : 1)} />}
          {!busy && !error && more && <button class="btn btn-quiet block fade-arrive-soft" onClick={() => load(page + 1)}>{t('More results')}</button>}
          {!busy && !error && !found.length && <p class="hint center fade-arrive-soft">{t('Open Library has nothing called that.')}</p>}
          <button class="btn btn-quiet block" onClick={byHand}><Icon name="pencil" size={18} /> {t('Add “{title}” by hand', { title: needle })}</button>
        </>
      )}
      {needle.length < 2 && !mine.length && <p class="hint center fade-arrive-soft">{t('Search millions of books from Open Library.')}</p>}
      <p class="attribution"><Icon name="books" size={14} /> {t('Book data and covers from Open Library')}</p>
    </Sheet>
  );
}
