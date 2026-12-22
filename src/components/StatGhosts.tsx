import { t } from '../lib/i18n';
import '../styles/stat-ghosts.css';

/** A stats page on its way: its first card, its tiles and its charts as quiet shapes, the size of what's coming. */
export function StatGhosts({ top, tiles = 0, cards = 2, wide, label = t('Loading…') }: {
  /** the height of the card across the top, if there is one */
  top?: number;
  tiles?: number;
  cards?: number;
  /** the charts run across the page on a desktop, instead of two to a row */
  wide?: boolean;
  label?: string;
}) {
  return (
    <div class="stack-l" role="status" aria-label={label}>
      {top && <span class="ghost sg-card" style={{ height: `${top}px` }} />}
      {tiles > 0 && <div class={`tiles${tiles === 8 ? ' eight' : ''}`}>{Array.from({ length: tiles }, (_, i) => <span class="ghost sg-tile" key={i} />)}</div>}
      <div class={wide ? 'sg-cards wide' : 'sg-cards'}>{Array.from({ length: cards }, (_, i) => <span class="ghost sg-card" key={i} />)}</div>
    </div>
  );
}
