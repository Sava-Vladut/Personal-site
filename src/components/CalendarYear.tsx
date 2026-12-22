// A year of days, GitHub style, as Streamer stats and Chat logs draw it: the year on a row of its own, the months
// under it, then the weeks across and Monday to Sunday down, each day a rounded cell shaded l0 (nothing) … l5 (most).
// One SVG with one pointer handler for all of its days, sized to fill the width it's given (no sideways scrolling
// down to 5 px cells); `split` breaks it into two half-years where the whole one would be that small. Styles: .cal-* in
// stats.css.
import type { ComponentChildren } from 'preact';
import { useMemo, useRef, useState } from 'preact/hooks';
import { WEEKDAYS, keyOf, monthShort } from '../lib/dates';
import { hideTip, moveTip, showTip, useWidth } from './charts';

const DAY = 86_400_000;
/** columns: a year spans 53 weeks, 54 when it starts late in one */
const COLS = 54;
/** narrower than this, a year that may split does: its days would be under 11 px, too small to tap */
const SPLIT_UNDER = 620;

interface Props {
  year: number;
  /** the first and last day shown ('YYYY-MM-DD'); days outside them aren't drawn */
  from: string;
  to: string;
  /** a day's class: l0 … l5, or unk (not known) / wait (still loading) */
  cls: (key: string) => string;
  /** what a day's tooltip says */
  tip: (key: string, at: number) => ComponentChildren;
  label: string;
  /** a day tapped or clicked; only days `can` allows */
  onPick?: (key: string) => void;
  can?: (key: string) => boolean;
  /** the day picked, outlined */
  picked?: string | null;
  /** said beside the year, e.g. its total */
  note?: string;
  /** without the year written over it, for a page that names the year itself */
  bare?: boolean;
  /** January to June over July to December when there's little room */
  split?: boolean;
  /** draw the year's days outside from … to as empty outlines, so a year always has its whole shape */
  rest?: boolean;
  /** the largest a day may be, in px with its gap */
  max?: number;
  class?: string;
}

export function CalendarYear({ year, from, to, cls, tip, label, onPick, can, picked, note, bare, split, rest, max = 16, class: extra }: Props) {
  const [ref, W] = useWidth();
  const jan1 = new Date(year, 0, 1);
  // the Monday of the week the year starts in
  const mon = new Date(year, 0, 1 - ((jan1.getDay() + 6) % 7)).getTime();
  const colOf = (d: Date) => Math.floor(Math.round((d.getTime() - mon) / DAY) / 7);
  const halves = !!split && W > 0 && W < SPLIT_UNDER;
  const L = halves ? 26 : 30, T = bare ? 18 : 36;
  // the second half starts with the week July does
  const mid = halves ? colOf(new Date(year, 6, 1)) : COLS;
  // years stacked under each other keep one width; a year on its own takes all it has
  const own = colOf(new Date(year, 11, 31)) + 1;
  const cols = halves ? Math.max(mid, own - mid) : bare ? own : COLS;
  // whole px, but thirds on a phone (as fine as its screen), where a px a day is a tenth of the width
  const fine = halves ? 3 : 1;
  const cell = Math.max(5, Math.min(max, Math.floor(((W - L) / cols) * fine) / fine));
  const gap = cell > 16 ? 3 : cell >= 10 ? 2 : 1;
  const under = 7 * cell + 24; // from one half's top to the next one's
  const w = L + cols * cell, h = T + 7 * cell + (halves ? under : 0);
  const X = (col: number) => L + (col < mid ? col : col - mid) * cell;
  const Y = (col: number, row = 0) => T + (col < mid ? 0 : under) + row * cell;
  const { days, others } = useMemo(() => {
    const days: { key: string; at: number; col: number; row: number }[] = [], others: { col: number; row: number }[] = [];
    for (const at = new Date(jan1); at.getFullYear() === year; at.setDate(at.getDate() + 1)) {
      const key = keyOf(at), col = colOf(at), row = (at.getDay() + 6) % 7;
      if (key < from || key > to) others.push({ col, row });
      else days.push({ key, at: at.getTime(), col, row });
    }
    return { days, others };
  }, [year, from, to]);
  const grid = useMemo(() => new Map(days.map((x) => [x.col * 7 + x.row, x])), [days]);
  const months = Array.from({ length: 12 }, (_, m) => ({ m, col: colOf(new Date(year, m, 1)) }));

  const at = (e: PointerEvent | MouseEvent) => {
    const box = (e.currentTarget as SVGElement).getBoundingClientRect();
    const x = Math.floor((e.clientX - box.left - L) / cell), y = e.clientY - box.top - T;
    const second = halves && y >= under;
    const row = Math.floor((second ? y - under : y) / cell);
    // off the end of the first half isn't the start of the second
    if (x < 0 || row < 0 || row >= 7 || (halves && !second && x >= mid)) return undefined;
    return grid.get((second ? x + mid : x) * 7 + row);
  };
  const over = (e: PointerEvent) => {
    const x = at(e);
    if (x) moveTip(e.clientX, e.clientY, () => tip(x.key, x.at));
    else if (e.pointerType === 'mouse') hideTip();
  };
  const down = (e: PointerEvent) => {
    const x = at(e);
    if (x) showTip(e.clientX, e.clientY, tip(x.key, x.at));
  };
  const click = (e: MouseEvent) => {
    const x = at(e);
    if (x && onPick && (can?.(x.key) ?? true)) onPick(x.key);
  };

  // from the keyboard: the arrows walk the days, Enter opens one; the tooltip (a live region) says which it's on
  const svg = useRef<SVGSVGElement>(null);
  const [cur, setCur] = useState<string | null>(null);
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !days.length) return;
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
    const i = days.findIndex((x) => x.key === (cur ?? picked));
    if (step) {
      e.preventDefault();
      const x = days[i < 0 ? days.length - 1 : Math.max(0, Math.min(days.length - 1, i + step))];
      const box = svg.current!.getBoundingClientRect();
      setCur(x.key);
      showTip(box.left + X(x.col) + cell / 2, box.top + Y(x.col, x.row), tip(x.key, x.at));
    } else if ((e.key === 'Enter' || e.key === ' ') && cur) {
      e.preventDefault();
      if (can?.(cur) ?? true) onPick?.(cur);
    } else if (e.key === 'Escape' && cur) {
      setCur(null);
      hideTip();
    }
  };
  const box = (x: { col: number; row: number }) => ({ x: X(x.col), y: Y(x.col, x.row), width: cell - gap, height: cell - gap, rx: Math.min(4, cell / 4) });

  return (
    <div ref={ref} class={`cal-year${extra ? ' ' + extra : ''}`}>
      {W > 0 && (
        <svg
          ref={svg} width={w} height={h} role={onPick ? 'application' : 'img'} aria-label={label} class={onPick ? 'picks' : undefined}
          onPointerMove={over} onPointerDown={down} onClick={click}
          onPointerLeave={(e: PointerEvent) => e.pointerType === 'mouse' && hideTip()}
          {...(onPick && { tabindex: 0, onKeyDown: key, onBlur: () => { if (cur) (setCur(null), hideTip()); } })}
        >
          {!bare && <text x={0} y={15} class="cal-y">{year}{note && <tspan class="cal-note" dx={8}>{note}</tspan>}</text>}
          {months.map(({ m, col }) => <text x={X(col)} y={Y(col) - 6} class="tick">{monthShort(year, m)}</text>)}
          {(halves ? [0, mid] : [0]).map((col) => [0, 2, 4].map((row) => (
            <text x={0} y={Y(col, row) + (cell - gap) / 2} dominant-baseline="central" class="tick">{WEEKDAYS[row]}</text>
          )))}
          {rest && others.map((x) => <rect {...box(x)} class="out" />)}
          {days.map((x) => (
            <rect {...box(x)} class={`${cls(x.key)}${x.key === picked ? ' on' : ''}${x.key === cur ? ' cur' : ''}`} />
          ))}
        </svg>
      )}
    </div>
  );
}
