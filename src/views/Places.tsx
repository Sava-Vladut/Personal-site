import { useMemo, useState } from 'preact/hooks';
import { EMOTION, coreOf, shortName } from '../data/emotions';
import { addDays, dayLabel, rangeLabel, timeLabel, todayKey } from '../lib/dates';
import { plainText } from '../lib/body';
import { previewOf } from '../lib/markdown';
import { goBack, navigate, navigateAfterSheet } from '../lib/router';
import { RANGES } from '../lib/stats';
import { useEntries, useSettings, type Entry } from '../lib/store';
import { Icon, NoteIcon, Sprite } from '../components/icons';
import { PlaceMap, type Pin } from '../components/PlaceMap';
import { Sheet } from '../components/Sheet';
import { WeatherMark, placeLabel, weatherOf } from '../components/weather';
import { RangeEmpty } from './stats/parts';
import { count, t } from '../lib/i18n';

/** Every entry saved with a place, on a map. `?focus=<entry id>` opens it close in on that entry; `?range=30d` keeps to Stats' range. */
export function MapView({ query }: { query: URLSearchParams }) {
  const entries = useEntries();
  const { places } = useSettings();
  const range = RANGES.find((r) => r[0] === query.get('range') && r[2]);
  const since = range ? addDays(todayKey(), 1 - range[2]!) : '';
  const placed = useMemo(() => entries.filter((e) => e.place), [entries]);
  const located = useMemo(() => (since ? placed.filter((e) => e.date >= since && e.date <= todayKey()) : placed), [placed, since]);
  const pins = useMemo(() => heatPins(located), [located]);
  const focus = located.find((e) => e.id === query.get('focus'))?.place ?? null;
  const [open, setOpen] = useState<string[] | null>(null);

  return (
    <div class="map-page">
      <PlaceMap pins={pins} focus={focus} onOpen={setOpen} remember={focus ? undefined : 'map' + (range?.[0] ?? '')} heat />
      <div class="map-bar">
        <button class="glass glass-btn round" onClick={() => goBack('stats?tab=map')} aria-label={t('Back')}><Icon name="arrow-left" /></button>
        <div class="glass map-title">
          <b>{t('Your map')}</b>
          <span>{t('{count} with a place', { count: count(located.length, 'entry', 'entries') })}{range && ` · ${range[1]}`}</span>
        </div>
      </div>
      {!located.length && placed.length > 0 && (
        <div class="map-empty card"><RangeEmpty text={t('No places in this range. Try a longer one.')} onAll={() => navigate('map', true)} /></div>
      )}
      {!placed.length && (
        <div class="map-empty card">
          <h2 class="title-s">{t('No places yet')}</h2>
          <p>{places ? t('Entries you write from now on will show up here, where you wrote them.') : t('Turn on Places in Settings, and the entries you write will show up here, where you wrote them.')}</p>
          {!places && <button class="btn btn-primary" onClick={() => navigate('settings?at=places')}>{t('Open Settings')}</button>}
        </div>
      )}
      <SpotSheet ids={open} located={located} onClose={() => setOpen(null)} />
    </div>
  );
}

/** Pins for the heat map: recent and strong feelings burn brighter; older ones linger, fainter. */
export function heatPins(located: Entry[]): Pin[] {
  const now = Date.now();
  return located.map((e) => ({
    id: e.id, lat: e.place!.lat, lon: e.place!.lon, core: e.emotions[0] ? coreOf(e.emotions[0]).id : null,
    weight: (0.35 + 0.65 * Math.exp(-Math.max(0, now - e.time) / (60 * 86_400_000))) * (0.6 + e.intensity * 0.12),
  }));
}

/** The entries at a spot you tapped on the map, in a sheet. */
export function SpotSheet({ ids, located, onClose }: { ids: string[] | null; located: Entry[]; onClose: () => void }) {
  const shown = ids ? located.filter((e) => ids.includes(e.id)) : [];
  // the sheet's title: the name most of its entries share
  const names = new Map<string, number>();
  shown.forEach((e) => names.set(placeLabel(e.place!), (names.get(placeLabel(e.place!)) ?? 0) + 1));
  const title = [...names].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return (
    <Sheet open={!!ids} onClose={onClose} title={<span class="row gap-s"><Icon name="map-pin" /> {title}</span>} label={title}>
      <div class="spot-list fade-rows-soft">
        {shown.map((e) => <SpotRow e={e} onGo={() => { navigateAfterSheet('note/' + e.id); onClose(); }} />)}
      </div>
    </Sheet>
  );
}

function SpotRow({ e, onGo }: { e: Entry; onGo: () => void }) {
  const em = e.emotions[0] ? EMOTION[e.emotions[0]] : null;
  const { heading, preview } = previewOf(plainText(e.text), e.title, 80);
  const feeling = em ? (em.depth === 0 ? shortName(em.id) : em.name) : '';
  const title = e.kind === 'checkin' ? feeling || t('Check-in') : heading || t('Untitled');
  const sub = e.kind === 'checkin' ? preview : [feeling, preview].filter(Boolean).join(' · ');
  const w = weatherOf(e);
  return (
    <button class="spot-row" onClick={onGo}>
      <span class="spot-ico">
        {e.kind === 'checkin' && em ? <Sprite core={em.core} size={16} /> : e.icon ? <NoteIcon id={e.icon} size={20} /> : <Icon name="notebook" size={18} />}
      </span>
      <span class="spot-main">
        <span class="spot-title">{title}</span>
        <span class="spot-sub">{sub || (e.kind === 'checkin' ? t('Check-in') : t('Note'))}</span>
      </span>
      <span class="spot-when">
        {w && <WeatherMark w={w} />} {e.dateEnd ? rangeLabel(e.date, e.dateEnd) : `${dayLabel(e.date)} · ${timeLabel(e.time)}`}
      </span>
    </button>
  );
}
