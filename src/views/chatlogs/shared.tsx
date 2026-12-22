import { Icon } from '../../components/icons';
import { formatDate, monthLabel, parseKey } from '../../lib/dates';
import { LOCALE, t } from '../../lib/i18n';
import { hours } from '../../lib/streamer';

export const num = (n: number) => n.toLocaleString(LOCALE);
export const monthName = (ym: string) => monthLabel(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1);
export const longDay = (k: string) => formatDate(parseKey(k), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** Time in chat: "3 h 20 min", or "under a minute" for a lone line. */
export const inChat = (ms: number) => (ms < 60_000 ? t('under a minute') : hours(ms));
const HOUR = 3_600_000;
/** Many streams' time in chat together, marked as the estimate it is: "≈ 131 h", to the hour from five up. */
export const about = (ms: number) => (ms < 60_000 ? '—' : `≈ ${hours(ms < 5 * HOUR ? ms : Math.round(ms / HOUR) * HOUR)}`);

/** Part of the report didn't load: why, and another go. */
export const Failed = ({ why, onRetry }: { why: string; onRetry: () => void }) => (
  <div class="empty-note" role="alert">
    <p>{why}</p>
    <button class="btn btn-quiet" onClick={onRetry}><Icon name="refresh" size={18} /> {t('Try again')}</button>
  </div>
);
