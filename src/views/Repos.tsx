import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { coreOf } from '../data/emotions';
import { keepOnLeave, kept, navigate } from '../lib/router';
import { ago, cachedRepos, connectGithub, excerpts, forgetRepos, getReadme, githubStatus, listGhRepos, relogin, repoFullName, useLoad, type GhRepo, type GithubStatus } from '../lib/github';
import { watchView } from '../lib/inView';
import { readmeExcerpt } from '../components/Readme';
import { usePref } from '../lib/prefs';
import { repoIdOf, toast, useReady, useRepos, type Repo } from '../lib/store';
import { feltWorlds } from '../components/cloud';
import { MediaHead, SortChip, SORTS, type Sort } from '../components/collection';
import { EmotionChip } from '../components/emotion';
import { PageHead } from '../components/PageHead';
import { Icon } from '../components/icons';
import { SearchField } from '../components/SearchField';
import { Sky } from '../components/Sky';
import { Stars } from '../components/books';
import { languageColor } from '../components/repos';
import { count, t } from '../lib/i18n';
import '../styles/media.css';
import '../styles/repos.css';

type Filter = 'all' | 'journaled' | 'public' | 'private';
const FILTERS: Filter[] = ['all', 'journaled', 'public', 'private'];

// with nothing felt yet: the cool of a terminal at night, and a spark of orange
const QUIET = ['calm-safety', 'sadness', 'hope-interest'];

/** A repo as the list shows it: what GitHub says now, and what you've written about it. */
interface Row { id: string; name: string; description: string; language: string; private: boolean; pushed: string; saved: Repo | null }

const journaled = (r: Repo | null) => !!r && (r.rating > 0 || r.emotions.length > 0 || r.text.trim() !== '');

function RepoRow({ row, last, i, connected }: { row: Row; last: boolean; i: number; connected: boolean }) {
  const card = useRef<HTMLButtonElement>(null);
  const [excerpt, setExcerpt] = useState(() => excerpts.get(row.id) ?? '');
  useEffect(() => {
    if (!connected || !card.current) return;
    let alive = true;
    let started = false;
    const load = (visible: boolean) => {
      if (!visible || started) return;
      started = true;
      getReadme(row.id.slice(2)).then(({ text }) => {
        const lines = text ? readmeExcerpt(text) : '';
        excerpts.set(row.id, lines);
        if (alive) setExcerpt(lines);
      }).catch(() => {}); // A preview is optional; the repo page offers retry and sign-in.
    };
    const stop = typeof IntersectionObserver === 'undefined' ? (load(true), () => {}) : watchView(card.current, load);
    return () => { alive = false; stop(); };
  }, [row.id, connected]);
  const r = row.saved;
  const [owner, name] = row.name.includes('/') ? [row.name.slice(0, row.name.indexOf('/') + 1), row.name.slice(row.name.indexOf('/') + 1)] : ['', row.name];
  const main = r?.emotions[0] ? coreOf(r.emotions[0]).id : null;
  return (
    <li class={`repo-item${last ? ' is-last' : ''}${main ? ' is-felt' : ''}`} style={{ '--i': Math.min(i, 14), '--c': main ? `var(--emo-${main})` : undefined }}>
      <span class="repo-branch" aria-hidden="true">{last ? '└─' : '├─'}</span>
      <button ref={card} class="repo-card card" onClick={() => navigate('repo/' + row.id)}>
        <span class="repo-line">
          <span class="repo-name"><small>{owner}</small>{name}</span>
          {row.private && <Icon name="lock" size={14} />}
          {r && r.rating > 0 && <Stars value={r.rating} size={13} />}
        </span>
        {row.description && <span class="repo-desc">{row.description}</span>}
        <span class="repo-meta">
          {row.language && <span class="repo-lang"><i style={{ background: languageColor(row.language) }} />{row.language}</span>}
          {row.pushed && <span>{ago(row.pushed)}</span>}
          {r?.emotions.slice(0, 3).map((id, k) => <EmotionChip id={id} size="sm" idle="view" delay={(r.created + k * 380) % 1300} />)}
        </span>
        {excerpt && <span class="repo-readme fade-arrive"><span class="repo-readme-label">README.md</span><span class="repo-readme-text">{excerpt}</span></span>}
      </button>
    </li>
  );
}

/** Repos on their way: quiet cards where they'll be. */
const GhostRepos = () => (
  <ol class="repo-tree" aria-hidden="true">
    {Array.from({ length: 5 }, () => <li class="repo-item is-ghost"><span class="repo-branch">├─</span><span class="repo-card card"><span class="ghost" /><span class="ghost" /></span></li>)}
  </ol>
);

/** Your GitHub repos, listed like a directory under a sky of code: rate them, say how they feel, and keep what you learn. */
export function Repos() {
  const saved = useRepos();
  const ready = useReady();
  const [filter, setFilter] = usePref<Filter>('repos-filter', 'all', FILTERS);
  const [sort, setSort] = usePref<Sort>('repos-sort', 'recent', SORTS.map(([s]) => s));
  // back from a repo: the same search
  const [q, setQ] = useState(() => kept<{ q: string }>('repos').q ?? '');
  const now = useRef(q);
  now.current = q;
  useEffect(() => keepOnLeave(() => ({ repos: { q: now.current } })), []);
  const [revision, setRevision] = useState(0);
  // Kept apart from the list: GitHub failing to list your repos (slow, or the server restarting) leaves you logged in.
  // A list read earlier this visit is drawn at once, so coming back finds the page as tall as it was left.
  const [known] = useState(cachedRepos);
  const [status, setStatus] = useState<GithubStatus | undefined>(known ? { configured: true, connected: true } : undefined);
  const live = useLoad(async () => {
    const s = await githubStatus();
    // GitHub ended this login: log in again by itself (a moment on GitHub and back), the page waiting meanwhile
    if (relogin(s, '#/repos')) return new Promise<never>(() => {});
    setStatus(s);
    if (!s.connected) return { items: [] as GhRepo[] };
    try {
      return { items: await listGhRepos() };
    } catch (e) {
      // only GitHub refusing the login itself means logged out
      if ((e as { status?: number }).status === 401) setStatus({ ...s, connected: false, offline: false });
      throw e;
    }
  }, 0, known && { items: known });
  const items = live.data?.items;
  // Back from GitHub's login: only a login that didn't happen is worth a word; the address loses its ?github= either way.
  useEffect(() => {
    const g = new URLSearchParams(location.hash.split('?')[1]).get('github');
    if (!g) return;
    if (g !== 'connected') toast(g === 'cancelled' ? t('GitHub login cancelled') : t('Couldn’t connect GitHub — try again'));
    history.replaceState(history.state, '', '#/repos');
  }, []);
  // Back online after a failed load: try again by itself.
  useEffect(() => {
    if (!live.error) return;
    const again = () => live.reload();
    addEventListener('online', again);
    return () => removeEventListener('online', again);
  }, [live.error]);

  const rows = useMemo(() => {
    const byId = new Map(saved.map((r) => [r.id, r]));
    const out: Row[] = (items ?? []).map((g) => {
      const id = repoIdOf(g.id);
      return { id, name: repoFullName(g), description: g.description, language: g.language, private: g.private, pushed: g.pushed, saved: byId.get(id) ?? null };
    });
    // repos you've written about that GitHub didn't list (not signed in, or gone from your account) stay, as you left them
    const seen = new Set(out.map((r) => r.id));
    for (const r of saved) if (!seen.has(r.id) && (items === undefined || journaled(r))) out.push({ id: r.id, name: r.name, description: r.description, language: r.language, private: r.private, pushed: '', saved: r });
    return out;
  }, [saved, items]);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = rows.filter((r) =>
      (filter === 'all' || (filter === 'journaled' ? journaled(r.saved) : filter === 'private' ? r.private : !r.private))
      && words.every((w) => `${r.name} ${r.description} ${r.language}`.toLowerCase().includes(w)));
    // recent is GitHub's own order, the last pushed first; among those you've journaled, the last you wrote about
    if (sort === 'title') list.sort((a, b) => a.name.slice(a.name.indexOf('/') + 1).localeCompare(b.name.slice(b.name.indexOf('/') + 1), undefined, { sensitivity: 'base' }));
    else if (sort === 'rating') list.sort((a, b) => (b.saved?.rating ?? 0) - (a.saved?.rating ?? 0));
    else if (filter === 'journaled') list.sort((a, b) => (b.saved?.updated ?? 0) - (a.saved?.updated ?? 0));
    return list;
  }, [rows, filter, sort, q]);

  const worlds = useMemo(() => feltWorlds(saved, QUIET), [saved]);
  const connected = !!status?.connected;
  const isPrivate = rows.filter((r) => r.private).length;
  const written = rows.filter((r) => journaled(r.saved)).length;
  const summary = [count(rows.length, 'repo', 'repos'), connected && `${isPrivate} ${t('private')}`, `${written} ${t('journaled')}`].filter(Boolean).join(' · ');

  const refresh = () => { forgetRepos(); setRevision((n) => n + 1); live.reload(); };

  return (
    <div class="page media-page repos-page">
      <div class="journal-top media-top" style={{ '--sky': `var(--emo-${worlds[0]})` }}>
        <Sky world={worlds[0]} worlds={worlds} letters="repos" />
        <PageHead
          title={t('Your repos')}
          subtitle={rows.length ? summary : t('Rate the things you build, say how they make you feel, and read their story in commits.')}
          wheel world={worlds[0]}
          actions={connected && (
            <button class="icon-btn" onClick={refresh} aria-label={t('Reload from GitHub')} title={t('Reload from GitHub')} disabled={live.loading}>
              <Icon name="refresh" />
            </button>
          )}
        />
        {rows.length > 0 && <SearchField value={q} onInput={setQ} label={t('Search your repos')} />}
      </div>

      <div class="media-panel">
        {live.error && !live.loading && (
          <div class="empty">
            <h2 class="title-s">{t('Couldn’t load your repos')}</h2>
            <p>{live.error}</p>
            <button class="btn btn-quiet" onClick={refresh}><Icon name="refresh" size={18} /> {t('Try again')}</button>
          </div>
        )}

        {!live.loading && !connected && (
          <div class="card repo-connect">
            <div class="row gap-s"><Icon name="brand-github" size={20} /> <b>{t('Bring in your GitHub repos')}</b></div>
            <p class="muted small">{status?.offline
              ? t('The app’s server isn’t running, so GitHub isn’t available.')
              : !status?.configured ? t('GitHub login isn’t set up on this server.')
              : t('Log in with GitHub to list your public and private repos here.')}</p>
            {status?.configured && <button class="btn btn-primary" onClick={() => connectGithub('#/repos')}>{t('Log in')}</button>}
          </div>
        )}

        {ready && connected && items && !rows.length && (
          <div class="empty"><h2 class="title-s">{t('No repos yet')}</h2><p>{t('Repos you own on GitHub show up here.')}</p></div>
        )}
        {rows.length > 0 && (
          <>
            <MediaHead title={q.trim() ? t('Found') : t('All repos')} count={shown.length}><SortChip sort={sort} onSort={setSort} /></MediaHead>
            <div class="chips scroll-x mx-chips fade-arrive-soft" role="toolbar" aria-label={t('Filter repos')}>
              {FILTERS.filter((f) => connected || f === 'all' || f === 'journaled').map((f) => (
                <button class="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {{ all: t('All'), journaled: t('Journaled'), public: t('Public'), private: t('Private') }[f]}
                </button>
              ))}
            </div>
          </>
        )}
        {rows.length > 0 && !shown.length && (
          <div class="empty-note center">
            <p>{filter === 'journaled' && !q.trim() ? t('Nothing journaled yet. Open a repo to rate it or say how it feels.') : t('No repos match.')}</p>
            <button class="btn btn-quiet" onClick={() => { setQ(''); setFilter('all'); }}>{t('Clear filters')}</button>
          </div>
        )}

        {shown.length > 0 && (
          <ol class="repo-tree" key={filter + sort}>
            {shown.map((row, i) => <RepoRow key={`${row.id}:${revision}`} row={row} last={i === shown.length - 1} i={i} connected={connected} />)}
          </ol>
        )}
        {live.loading && !items && <GhostRepos />}
      </div>
    </div>
  );
}
