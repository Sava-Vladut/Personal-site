import { navigate } from '../../lib/router';
import { hideTip, touched } from '../../components/charts';
import { t } from '../../lib/i18n';

/** To the journal, at one day. */
export function openDay(day: string) {
  hideTip();
  navigate('?day=' + day);
}

/** Under a day's tooltip: the way to its entries. A mouse clicks the day itself; a tap only shows the tooltip, so there it's a button. */
export const DayLink = ({ day }: { day: string }) =>
  touched()
    // the press mustn't move the focus: the mark losing it would take the tooltip away before the tap lands
    ? <button class="btn btn-quiet btn-s tip-open" onMouseDown={(e) => e.preventDefault()} onClick={() => openDay(day)}>{t('Open day')}</button>
    : <span>{t('Click to open')}</span>;
