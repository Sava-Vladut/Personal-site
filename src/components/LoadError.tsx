import { t } from '../lib/i18n';
import { Icon } from './icons';

/** Something in a sheet that didn't load: what went wrong, and a way to ask again. */
export const LoadError = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <div class="empty-note center fade-arrive-soft">
    <p class="error">{text}</p>
    <button type="button" class="btn btn-quiet" onClick={onRetry}><Icon name="refresh" size={18} /> {t('Try again')}</button>
  </div>
);
