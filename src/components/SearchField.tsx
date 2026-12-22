import type { Ref } from 'preact';
import { useRef } from 'preact/hooks';
import { t } from '../lib/i18n';
import { Icon, type UiName } from './icons';

/**
 * The search field every list uses: the glass, the words, and a ✕ that clears them and keeps the cursor there. On a
 * computer "/" goes to the first one on the page (lib/shortcuts.ts); Escape clears it, then leaves it.
 */
export function SearchField({ value, onInput, label, placeholder = label, icon = 'search', autoFocus, class: extra, inputRef, onKeyDown, onFocus, onBlur }: {
  value: string;
  onInput: (value: string) => void;
  /** What it searches, for screen readers; also the placeholder unless that's given. */
  label: string;
  placeholder?: string;
  icon?: UiName;
  autoFocus?: boolean;
  class?: string;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (e: KeyboardEvent) => void;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  const box = useRef<HTMLLabelElement>(null);
  return (
    <label class={`search${extra ? ` ${extra}` : ''}`} ref={box}>
      <Icon name={icon} size={18} />
      <input
        ref={inputRef}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        autoFocus={autoFocus}
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        enterKeyHint="search"
        onInput={(e) => onInput(e.currentTarget.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented || e.isComposing) return;
          if (e.key === 'Enter') e.currentTarget.blur(); // puts a phone's keyboard away
          else if (e.key === 'Escape') {
            // in a sheet, Escape with nothing typed closes the sheet
            if (value) (e.preventDefault(), e.stopPropagation(), onInput(''));
            else if (!e.currentTarget.closest('.sheet')) e.currentTarget.blur();
          }
        }}
      />
      {value && (
        <button type="button" class="icon-btn small search-clear" onClick={(e) => { e.preventDefault(); onInput(''); box.current?.querySelector('input')?.focus(); }} aria-label={t('Clear search')}>
          <Icon name="x" size={16} />
        </button>
      )}
    </label>
  );
}
