// The Activity card on Chat logs: one year at a time as GitHub draws it, as wide as the card, with the year's figures
// around it; under it every year by month, so they compare at a glance and any month is a tap away.
import { useMemo } from 'preact/hooks';
import { CalendarYear } from '../../components/CalendarYear';
import { TipRow, tipProps } from '../../components/charts';
import { Icon } from '../../components/icons';
import { shadeOf, shadesOf, type Lookup, type Reading, type Sum } from '../../lib/chatlogs';
import { formatDate, keyOf, monthLabel, monthShort, parseKey, todayKey } from '../../lib/dates';
import { noun, t } from '../../lib/i18n';
import { Failed, about, inChat, longDay, num } from './shared';

const dayMonth = (k: string) => formatDate(parseKey(k), { day: 'numeric', month: 'short' });
const pad = (n: number) => String(n).padStart(2, '0');

interface Props {
  d: Lookup;
  h: Reading;
  /** newest first */
  years: number[];
  year: number;
  month: string;
  day: string | null;
  onYear: (y: number) => void;
  onMonth: (m: string) => void;
  onDay: (k: string) => void;
  onRetry: () => void;
}

export function Activity({ d, h, years, year, month, day, onYear, onMonth, onDay, onRetry }: Props) {
  const sum = h.years.get(year);
  const logged = useMemo(() => new Set(d.months), [d.months]);
  const reading = [...h.waiting].some((m) => m.startsWith(`${year}-`));
  // the shades go by the year's own spread, so a quiet chatter's busy day still looks busy
  const cuts = useMemo(() => shadesOf(Object.entries(h.days).filter(([k]) => k.startsWith(`${year}-`)).map(([, n]) => n)), [h.days, year]);
  const waits = (k: string) => h.waiting.has(k.slice(0, 7)) && logged.has(k.slice(0, 7));
  const older = years[years.indexOf(year) + 1], newer = years[years.indexOf(year) - 1];

  return (
    <section class="card chart-card wide cl-activity">
      <header class="chart-head">
        <div>
          <h3 class="chart-title">{t('Activity')}</h3>
          <p class="chart-sub">{t('Pick a day or a month to read it.')}</p>
        </div>
        {years.length > 1 && (
          <div class="cl-step">
            <button class="icon-btn small" disabled={!older} onClick={() => older && onYear(older)} aria-label={t('Earlier year')} title={older ? String(older) : undefined}><Icon name="chevron-left" size={18} /></button>
            <b aria-live="polite">{year}</b>
            <button class="icon-btn small" disabled={!newer} onClick={() => newer && onYear(newer)} aria-label={t('Later year')} title={newer ? String(newer) : undefined}><Icon name="chevron-right" size={18} /></button>
          </div>
        )}
      </header>

      <div class="cl-sum">
        <p><b>{num(sum?.total ?? 0)}</b> {t('{messages} in {year}', { messages: noun(sum?.total ?? 0, 'message', 'messages'), year: String(year) })}</p>
        <p><b>{about(sum?.time ?? 0)}</b> {t('in chat')}</p>
        {reading && <p class="cl-reading">{t('Reading… {done} of {n} months', { done: h.done, n: h.of })}</p>}
        <Key cuts={cuts} />
      </div>

      <CalendarYear
        bare split rest max={24}
        year={year}
        from={`${d.months[0]}-01`}
        to={todayKey()}
        cls={(k) => (waits(k) ? 'wait' : `l${shadeOf(h.days[k] ?? 0, cuts)}`)}
        label={t('Messages in {year}. The arrow keys move between days, Enter opens one.', { year: String(year) })}
        picked={day}
        can={(k) => (h.days[k] ?? 0) > 0}
        onPick={onDay}
        tip={(k) => {
          const n = h.days[k] ?? 0;
          return (
            <>
              <div class="tip-title">{longDay(k)}</div>
              {waits(k) ? <TipRow value="…" label={t('Loading…')} /> : <TipRow value={n ? num(n) : t('none')} label={noun(n, 'message', 'messages')} />}
              {h.time[k] !== undefined && <TipRow value={inChat(h.time[k])} label={t('in chat')} />}
            </>
          );
        }}
      />

      {h.error && <Failed why={h.error} onRetry={onRetry} />}
      <Facts sum={sum} days={h.days} onDay={onDay} />
      <Years h={h} logged={logged} years={years} year={year} month={month} onYear={onYear} onMonth={onMonth} />
      <p class="sr-small cl-how">{t('Time in chat is an estimate: from the first message to the last in each stream. Messages more than 3 hours apart count as separate streams.')}</p>
    </section>
  );
}

/** Less … More, each shade saying how many messages it stands for. */
function Key({ cuts }: { cuts: number[] }) {
  const range = (l: number) => {
    const from = l === 1 ? 1 : cuts[l - 2] + 1, to = cuts[l - 1];
    return l === 5 ? t('{n} or more', { n: num(from) }) : to <= from ? num(from) : `${num(from)}–${num(to)}`;
  };
  // two shades can begin at the same number when the days are all alike; the one nothing falls in isn't shown
  const used = [1, 2, 3, 4, 5].filter((l) => l === 1 || l === 5 || cuts[l - 1] > cuts[l - 2]);
  return (
    <div class="cal-key cl-key">
      <span>{t('Less')}</span>
      {used.map((l) => {
        const says = `${range(l)} ${t('messages a day')}`;
        return <i class={`l${l}`} role="img" {...tipProps(() => <TipRow value={range(l)} label={t('messages a day')} />, says)} tabindex={-1} />;
      })}
      <span>{t('More')}</span>
    </div>
  );
}

function Facts({ sum, days, onDay }: { sum: Sum | undefined; days: Record<string, number>; onDay: (k: string) => void }) {
  if (!sum?.total) return null;
  const long = sum.longest && sum.longest[1] > sum.longest[0] ? sum.longest : null;
  const longDay = long && keyOf(new Date(long[0]));
  return (
    <dl class="cl-facts">
      <div><dt>{t('Days with messages')}</dt><dd>{num(sum.active)}</dd></div>
      <div><dt>{t('Most days in a row')}</dt><dd>{num(sum.row)}</dd></div>
      <div><dt>{t('Streams')}</dt><dd>{num(sum.streams)}</dd></div>
      <div><dt>{t('Per stream')}</dt><dd>{sum.streams ? inChat(sum.time / sum.streams) : '—'}</dd></div>
      <div>
        <dt>{t('Busiest day')}</dt>
        <dd>{sum.busiest ? <button onClick={() => onDay(sum.busiest!)}>{num(days[sum.busiest])} <small>{dayMonth(sum.busiest)}</small></button> : '—'}</dd>
      </div>
      <div>
        <dt>{t('Longest stream')}</dt>
        <dd>{long && longDay ? <button onClick={() => onDay(longDay)}>{inChat(long[1] - long[0])} <small>{dayMonth(longDay)}</small></button> : '—'}</dd>
      </div>
    </dl>
  );
}

/** Every year by month, all on one scale. A month opens its messages, a year its calendar. */
function Years({ h, logged, years, year, month, onYear, onMonth }: { h: Reading; logged: Set<string>; years: number[]; year: number; month: string; onYear: (y: number) => void; onMonth: (m: string) => void }) {
  const cuts = useMemo(() => shadesOf(Object.values(h.months)), [h.months]);
  return (
    <table class="cl-years">
      <thead>
        <tr>
          <th scope="col" aria-label={t('Year')} />
          {Array.from({ length: 12 }, (_, m) => <th scope="col"><span class="cl-m-long">{monthShort(year, m)}</span><span class="cl-m-short" aria-hidden="true">{monthShort(year, m).slice(0, 1)}</span></th>)}
          <th scope="col" class="n">{t('Messages')}</th>
          <th scope="col" class="n">{t('In chat')}</th>
        </tr>
      </thead>
      <tbody>
        {years.map((y) => {
          const sum = h.years.get(y);
          return (
            <tr key={y} class={y === year ? 'on' : undefined}>
              <th scope="row"><button onClick={() => onYear(y)} aria-pressed={y === year}>{y}</button></th>
              {Array.from({ length: 12 }, (_, i) => {
                const m = `${y}-${pad(i + 1)}`, n = h.months[m] ?? 0, wait = h.waiting.has(m), name = monthLabel(y, i);
                const says = wait ? t('Loading…') : `${n ? num(n) : t('none')} ${noun(n, 'message', 'messages')}`;
                return (
                  <td>
                    {logged.has(m) ? (
                      <button
                        class={`cl-m m${shadeOf(n, cuts)}${wait ? ' wait' : ''}`}
                        aria-pressed={m === month}
                        onClick={() => onMonth(m)}
                        {...tipProps(() => <><div class="tip-title">{name}</div><TipRow value={wait ? '…' : n ? num(n) : t('none')} label={wait ? t('Loading…') : noun(n, 'message', 'messages')} /></>, `${name}: ${says}`)}
                      >
                        <span>{wait ? '' : num(n)}</span>
                      </button>
                    ) : <span class="cl-m none" />}
                  </td>
                );
              })}
              <td class="n">{num(sum?.total ?? 0)}<span class="cl-word"> {noun(sum?.total ?? 0, 'message', 'messages')}</span></td>
              <td class="n">{about(sum?.time ?? 0)}<span class="cl-word"> {t('in chat')}</span></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
