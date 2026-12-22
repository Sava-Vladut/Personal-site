import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { EMOTION, shortName } from '../data/emotions';
import { plainText } from '../lib/body';
import { rangeLabel, timeLabel, dayLabel } from '../lib/dates';
import { stripMarkdown } from '../lib/markdown';
import { navigate } from '../lib/router';
import { takeDown } from '../lib/share';
import { deleteEntry, observable, saveEntry, toast, uid, type Entry } from '../lib/store';
import { Icon, type UiName } from './icons';
import { Sheet } from './Sheet';
import { haptic } from '../lib/haptics';
import { swallowLiftClick } from '../lib/taps';
import { t } from '../lib/i18n';

const HOLD_MS = 450;

/** The held entry, and where the mouse right-clicked it: a mouse gets a small menu there, a finger gets a sheet. */
const menu$ = observable<{ e: Entry; at?: { x: number; y: number } } | null>(null);

/**
 * Tap opens the entry; holding it (or right-clicking) brings up its options instead.
 * Spread the result onto the entry's button.
 */
export function useHold(e: Entry, onTap: () => void) {
  const timer = useRef(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const touch = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const cancel = () => {
    clearTimeout(timer.current);
    start.current = null;
  };
  const open = (touch: boolean, at?: { x: number; y: number }) => {
    cancel();
    held.current = true;
    // first: on iOS the tick is a click of its own, which the lift's swallowed click mustn't take
    haptic(10);
    if (touch) swallowLiftClick();
    getSelection()?.removeAllRanges();
    menu$.set({ e, at: touch ? undefined : at });
  };
  return {
    onPointerDown(ev: PointerEvent) {
      held.current = false;
      touch.current = ev.pointerType !== 'mouse';
      if (!touch.current || !ev.isPrimary) return; // a mouse right-clicks instead
      start.current = { x: ev.clientX, y: ev.clientY };
      timer.current = setTimeout(() => open(true), HOLD_MS);
    },
    onPointerMove(ev: PointerEvent) {
      const s = start.current;
      if (s && Math.hypot(ev.clientX - s.x, ev.clientY - s.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel, // the list started scrolling
    onContextMenu(ev: MouseEvent) {
      ev.preventDefault();
      if (held.current) return; // Android fires this for a long press too
      let at = { x: ev.clientX, y: ev.clientY };
      if (!at.x && !at.y) {
        // the keyboard's menu key: open it at the entry's corner
        const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
        at = { x: r.left + 16, y: r.top + 16 };
      }
      open(touch.current, at);
    },
    onClick() {
      if (held.current) held.current = false;
      else onTap();
    },
  };
}

/** Deletes an entry, with a toast to bring it back. */
export async function removeEntry(e: Entry) {
  const removed = await deleteEntry(e.id);
  takeDown(removed);
  // a note brought back by Undo is private again: its public copy is gone
  if (removed) toast(e.kind === 'note' ? t('Note deleted') : t('Check-in deleted'), { label: t('Undo'), run: () => saveEntry({ ...removed, share: null }) });
}

/** Pins a note to the top of the journal, or lets it go back to its day. */
export async function togglePin(e: Entry) {
  const pinned = !e.pinned;
  const saved = await saveEntry({ ...e, pinned });
  toast(pinned ? t('Pinned to the top') : t('Unpinned'), { label: t('Undo'), run: () => saveEntry({ ...saved, pinned: !pinned }) });
}

/** Makes a note glow on the journal, in a little sky of its own, or lets it go back to plain. */
export async function toggleHighlight(e: Entry) {
  const highlighted = !e.highlighted;
  const saved = await saveEntry({ ...e, highlighted });
  toast(highlighted ? t('Highlighted') : t('Highlight removed'), { label: t('Undo'), run: () => saveEntry({ ...saved, highlighted: !highlighted }) });
}

/** Keeps a copy of a note, right after it, with a toast to open it. */
export async function duplicateEntry(e: Entry) {
  const now = Date.now();
  try {
    const copy = await saveEntry({ ...e, share: null, id: uid(), title: e.title.trim() ? t('{title} (copy)', { title: e.title.trim() }) : '', time: e.time + 1, created: now, updated: now });
    toast(t('Note duplicated'), { label: t('Open'), run: () => navigate('note/' + copy.id) });
  } catch {
    toast(t('Couldn’t save this note. Try again.'));
  }
}

/** The options for the entry that was held. Rendered once, by the app. */
export function EntryMenu() {
  const m = menu$.use();
  // keep showing the last entry while the sheet slides away
  const last = useRef(m);
  if (m) last.current = m;
  const shown = m ?? last.current;
  const close = () => {
    getSelection()?.removeAllRanges();
    menu$.set(null);
  };
  if (!shown) return null;

  const { e: entry, at } = shown;
  const isNote = entry.kind === 'note';
  const text = stripMarkdown(plainText(entry.text)).trim();
  const em = entry.emotions[0] ? EMOTION[entry.emotions[0]] : null;
  const name = isNote
    ? entry.title.trim() || text.split('\n')[0].slice(0, 60) || t('Untitled')
    : em ? (em.depth === 0 ? shortName(em.id) : em.name) : t('Check-in');
  const when = entry.dateEnd ? rangeLabel(entry.date, entry.dateEnd) : `${dayLabel(entry.date)} · ${timeLabel(entry.time)}`;
  // the words as they read, without the Markdown or the tags' ids (`@[person:…|Ana]` is Ana)
  const shareText = [entry.title.trim(), text].filter(Boolean).join('\n\n');

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      toast(t('Copied'));
    } catch {
      toast(t('Couldn’t copy'));
    }
  };
  const share = () => navigator.share({ title: entry.title.trim() || undefined, text: shareText }).catch(() => {});

  const actions: { icon: UiName; label: string; run: () => unknown; danger?: boolean }[] = [];
  if (isNote) actions.push({ icon: entry.pinned ? 'pinned-off' : 'pin', label: entry.pinned ? t('Unpin') : t('Pin to the top'), run: () => { haptic(); return togglePin(entry); } });
  if (isNote) actions.push({ icon: 'highlight', label: entry.highlighted ? t('Remove highlight') : t('Highlight note'), run: () => { haptic(); return toggleHighlight(entry); } });
  if (isNote) actions.push({ icon: 'copy-plus', label: t('Duplicate'), run: () => duplicateEntry(entry) });
  if (shareText) actions.push({ icon: 'copy', label: t('Copy text'), run: copyText });
  if (shareText && 'share' in navigator) actions.push({ icon: 'share', label: t('Share'), run: share });
  actions.push({ icon: 'trash', label: isNote ? t('Delete note') : t('Delete check-in'), run: () => { haptic(12); return removeEntry(entry); }, danger: true });
  const run = (f: () => unknown) => () => {
    close();
    f();
  };

  if (at) return <ContextMenu key={entry.id + at.x + at.y} at={at} open={!!m} onClose={close} label={t('Options for {name}', { name })} actions={actions.map((a) => ({ ...a, run: run(a.run) }))} />;

  return (
    <Sheet
      open={!!m}
      onClose={close}
      label={t('Options for {name}', { name })}
      title={
        <span class="menu-head">
          <span class="menu-name">{name}</span>
          <span class="menu-when">{when}</span>
        </span>
      }
    >
      <div class="card list menu-list">
        {actions.map((a) => (
          <button class={`list-row action${a.danger ? ' danger' : ''}`} onClick={run(a.run)}>
            <span class="row gap-s"><Icon name={a.icon} size={18} /> {a.label}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/** A mouse's right-click menu: opens at the pointer, kept inside the window, and leaves the page where it is. */
function ContextMenu({ at, open, onClose, label, actions }: {
  at: { x: number; y: number };
  open: boolean;
  onClose: () => void;
  label: string;
  actions: { icon: UiName; label: string; run: () => void; danger?: boolean }[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // once closed it fades away rather than vanishing
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => setGone(true), 130);
    return () => clearTimeout(timer);
  }, [open]);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const el = ref.current!;
    const { width, height } = el.getBoundingClientRect();
    const pad = 8;
    const left = at.x + width + pad > innerWidth ? Math.max(pad, at.x - width) : at.x;
    const top = at.y + height + pad > innerHeight ? Math.max(pad, at.y - height) : at.y;
    setPos({ left, top });
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    const away = (ev: Event) => {
      if (!ref.current?.contains(ev.target as Node)) closeRef.current();
    };
    const shut = () => closeRef.current();
    addEventListener('pointerdown', away, true);
    addEventListener('contextmenu', away, true);
    addEventListener('scroll', shut, true);
    addEventListener('resize', shut);
    addEventListener('blur', shut);
    return () => {
      removeEventListener('pointerdown', away, true);
      removeEventListener('contextmenu', away, true);
      removeEventListener('scroll', shut, true);
      removeEventListener('resize', shut);
      removeEventListener('blur', shut);
      if (document.activeElement === document.body || ref.current?.contains(document.activeElement)) prev?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (gone) return null;

  const onKeyDown = (ev: KeyboardEvent) => {
    const items = [...ref.current!.querySelectorAll<HTMLElement>('button')];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => (ev.preventDefault(), items[(n + items.length) % items.length]?.focus());
    if (ev.key === 'Escape' || ev.key === 'Tab') (ev.preventDefault(), onClose());
    else if (ev.key === 'ArrowDown') go(i + 1);
    else if (ev.key === 'ArrowUp') go(i - 1);
    else if (ev.key === 'Home') go(0);
    else if (ev.key === 'End') go(-1);
  };

  return (
    <div
      ref={ref}
      class={`ctx-menu glass${open ? '' : ' closing'}`}
      inert={!open}
      role="menu"
      aria-label={label}
      style={pos ? { left: pos.left, top: pos.top } : { left: at.x, top: at.y, visibility: 'hidden' }}
      onKeyDown={onKeyDown}
      onContextMenu={(ev) => ev.preventDefault()}
    >
      {actions.map((a) => (
        <button role="menuitem" class={`ctx-item${a.danger ? ' danger' : ''}`} onClick={a.run}>
          <Icon name={a.icon} size={16} /> {a.label}
        </button>
      ))}
    </div>
  );
}
