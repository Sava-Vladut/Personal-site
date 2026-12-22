import { useEffect, useState } from 'preact/hooks';
import { bodyOf, itemKey, itemsOf, rowRatios, type Item, type Media } from '../lib/body';
import { rangeLabel } from '../lib/dates';
import { imageSrc } from '../lib/images';
import { readShared, type PublicDetails, type PublicNote } from '../lib/share';
import type { Entry, Music, Person } from '../lib/store';
import { EmotionChip, INTENSITY } from '../components/emotion';
import { Icon } from '../components/icons';
import { Markdown, footnotesOf } from '../components/Markdown';
import { MusicEmbed, MusicThing, isTape, musicSub } from '../components/music';
import { Avatar } from '../components/people';
import { WeatherMark } from '../components/weather';
import { t } from '../lib/i18n';
import '../styles/shared.css';

type Note = PublicNote & { shared: number };

/** A note someone chose to make public, read by anyone with its link. No journal, no sign-in: this page never touches the reader's storage. */
export function Shared({ token }: { token: string }) {
  const [note, setNote] = useState<Note | 'gone' | 'loading' | 'error'>('loading');
  const load = () => {
    setNote('loading');
    readShared(token).then(setNote, () => setNote('error'));
  };
  useEffect(load, [token]);
  useEffect(() => {
    if (typeof note === 'object') document.title = note.title || t('A note');
  }, [note]);

  if (typeof note === 'string') {
    return (
      <main class="app route-shared">
        <div class="page shared">
          {note === 'loading' ? <p class="empty-note center loading-note">{t('Loading…')}</p> : <div class="empty fade-arrive-soft">
            <h1 class="title-s">{note === 'gone' ? t('This note isn’t shared') : t('Couldn’t load this note')}</h1>
            {note === 'gone' && <p>{t('The link may have been stopped, or it was typed wrong.')}</p>}
            {note === 'error' && <><p>{t('Check your connection and try again.')}</p><button class="btn btn-quiet" onClick={load}><Icon name="refresh" size={18} /> {t('Try again')}</button></>}
          </div>}
        </div>
      </main>
    );
  }

  // the same arrangement the writer sees: text, picture, text, picture…
  const body = bodyOf({ text: note.text, photos: note.photos, images: note.images } as Entry);
  // footnotes numbered over the whole note: its words between pictures are drawn each on their own
  const footnotes = footnotesOf(note.text);
  const src = (it: Item, size: 'thumb' | 'full') => {
    if (it.kind === 'photo') return `/api/share/${token}/${it.id}`;
    const img = note.images.find((i) => i.url === it.url);
    return img ? imageSrc(img, size) : '';
  };
  const cover = note.cover && ('photo' in note.cover ? `/api/share/${token}/${note.cover.photo.id}` : imageSrc(note.cover.image, 'full'));
  const crop = note.cover?.crop;
  const at = crop && `${crop.x * 100}% ${crop.y * 100}%`;

  return (
    <main class="app route-shared">
      <article class="page shared fade-arrive-soft">
        <header class={`shared-head${cover ? ' has-cover' : ''}`}>
          {cover && (
            <img
              class="shared-cover"
              src={cover}
              alt=""
              referrerpolicy="no-referrer"
              style={crop && { objectPosition: at, transformOrigin: at, transform: crop.zoom > 1 ? `scale(${crop.zoom})` : undefined }}
            />
          )}
          {note.title && <h1 class="shared-title">{note.title}</h1>}
          <div class="shared-when">{rangeLabel(note.date, note.dateEnd)}</div>
          {note.details && <Details d={note.details} date={note.date} />}
        </header>
        <div class="note-body is-reading shared-body">
          {body.texts.map((text, i) => (
            <>
              {i > 0 && <Pic m={body.media[i - 1]} note={note} src={src} />}
              {text.trim() && <Markdown text={text} footnotes={footnotes} />}
            </>
          ))}
        </div>
        {note.details?.music && (
          <section class="shared-music">
            {note.details.music.map((m) => <Deck key={m.kind + m.id} m={m} />)}
          </section>
        )}
        <footer class="shared-foot">{t('Shared from My Mind')}</footer>
      </article>
    </main>
  );
}

function Pic({ m, note, src }: { m: Media; note: Note; src: (it: Item, size: 'thumb' | 'full') => string }) {
  const items = itemsOf(m).filter((it) => src(it, 'full'));
  if (!items.length) return null;
  const row = m.kind === 'album' && items.length > 1;
  const size = m.size ?? 100;
  const align = size < 100 ? m.align : undefined;
  const first = items[0];
  const photo = first.kind === 'photo' ? note.photos.find((p) => p.id === first.id) : undefined;
  const web = (it: Item) => (it.kind === 'image' ? note.images.find((i) => i.url === it.url) : undefined);
  const credit = !row && first.kind === 'image' ? web(first) : undefined;
  // a row's pictures side by side at the same height, each as wide as its shape, as in the note itself
  // (components/NoteMedia.tsx); no taller than 70% of the screen, a row by its shape, a picture by its own
  const ratios = row ? rowRatios(items, note) : [];
  const ratio = row ? ratios.reduce((a, b) => a + b, 0) : photo ? photo.w / photo.h : credit?.w && credit.h ? credit.w / credit.h : 0;
  return (
    <figure
      class={`media shared-media${row ? ' is-row' : ''}${align ? ' is-' + align : ''}`}
      style={{ width: `${size}%`, maxWidth: ratio ? `calc(70svh * ${ratio.toFixed(4)})` : undefined }}
    >
      <a class="media-pic" href={src(first, 'full')} target="_blank" rel="noopener noreferrer" aria-label={t('Open the picture')}>
        {row ? (
          <div class="pic-row" style={{ aspectRatio: ratio.toFixed(4) }}>
            {items.map((it, k) => (
              <span key={itemKey(it)} class="row-tile" style={{ flexGrow: ratios[k].toFixed(4) }}>
                <img src={src(it, 'thumb')} alt={m.alt || web(it)?.title || ''} loading="lazy" referrerpolicy="no-referrer" />
              </span>
            ))}
          </div>
        ) : (
          <img
            src={src(first, 'full')}
            alt={m.alt || credit?.title || ''}
            loading="lazy"
            referrerpolicy="no-referrer"
            style={photo ? { aspectRatio: `${photo.w} / ${photo.h}` } : credit?.w && credit.h ? { aspectRatio: `${credit.w} / ${credit.h}` } : undefined}
          />
        )}
      </a>
      {(m.caption || credit?.credit) && (
        <figcaption>
          {m.caption && <span class="media-caption">{m.caption}</span>}
          {credit?.credit && <span class="shared-credit">{credit.credit}</span>}
        </figcaption>
      )}
    </figure>
  );
}

/** The details the writer chose to show: how it felt, who was there, where, and the sky. */
function Details({ d, date }: { d: PublicDetails; date: string }) {
  const f = d.feelings;
  return (
    <div class="shared-details">
      {d.weather && <span class="shared-detail"><WeatherMark w={{ ...d.weather, day: date }} size={14} /></span>}
      {d.place && <span class="shared-detail"><Icon name="map-pin" size={14} /> <span>{d.place.name}</span></span>}
      {f?.emotions.map((id) => <EmotionChip key={id} id={id} size="sm" />)}
      {f && <span class="shared-intensity">{INTENSITY[f.intensity - 1]}</span>}
      {d.people?.map((p, i) => (
        <span key={i} class="emo emo-sm person-chip">
          <Avatar p={{ name: p.name, icon: p.icon, emotions: [] } as unknown as Person} size={16} />
          <span class="emo-name">{p.name}</span>
        </span>
      ))}
    </div>
  );
}

/** Music in a public note: tap to open Spotify's player beneath. */
function Deck({ m }: { m: Music }) {
  const [on, setOn] = useState(false);
  return (
    <div class={`deck${on ? ' is-on' : ''}${isTape(m) ? ' is-tape' : ''}`}>
      <button class="deck-main" aria-expanded={on} onClick={() => setOn(!on)} aria-label={on ? t('Close the player for {title}', { title: m.title }) : t('Play {title}', { title: m.title })}>
        <MusicThing m={m} />
        <span class="track-main">
          <span class="track-title">{m.title}</span>
          <span class="track-sub">{musicSub(m)}</span>
        </span>
        <span class="deck-button"><Icon name={on ? 'player-pause' : 'player-play'} size={18} stroke={2} /></span>
      </button>
      {on && (
        <div class="deck-player">
          <MusicEmbed m={m} />
          <a class="btn btn-quiet btn-s" href={m.link} target="_blank" rel="noopener noreferrer"><Icon name="brand-spotify" size={16} /> Spotify</a>
        </div>
      )}
    </div>
  );
}
