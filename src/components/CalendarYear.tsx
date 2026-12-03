// A year of days, GitHub style, as Streamer stats and Chat logs draw it: the year on a row of its own, the months
// under it, then the weeks across and Monday to Sunday down, each day a rounded cell shaded l0 (nothing) … l5 (most).
// One SVG with one pointer handler for all of its days, sized to fill the width it's given (no sideways scrolling
// down to 5 px cells). Styles: .cal-* in stats.css.
import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { WEEKDAYS, keyOf, monthShort } from '../lib/dates';
import { hideTip, moveTip, showTip, useWidth } from './charts';

const DAY = 86_400_000;
/** columns: a year spans 53 weeks, 54 when it starts late in one */
const COLS = 54;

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
  class?: string;
}

export function CalendarYear({ year, from, to, cls, tip, label, onPick, can, picked, note, class: extra }: Props) {
  const [ref, W] = useWidth();
  const jan1 = new Date(year, 0, 1);
  // the Monday of the week the year starts in
  const mon = new Date(year, 0, 1 - ((jan1.getDay() + 6) % 7)).getTime();
  const L = 30, T = 36;
  const cell = Math.max(5, Math.min(16, Math.floor((W - L) / COLS)));
  const gap = cell >= 10 ? 2 : 1;
  const w = L + COLS * cell, h = T + 7 * cell;
  const days = useMemo(() => {
    const out: { key: string; at: number; col: number; row: number }[] = [];
    for (const at = new Date(jan1); at.getFullYear() === year; at.setDate(at.getDate() + 1)) {
      const key = keyOf(at);
      if (key < from || key > to) continue;
      const off = Math.round((at.getTime() - mon) / DAY);
      out.push({ key, at: at.getTime(), col: Math.floor(off / 7), row: (at.getDay() + 6) % 7 });
    }
    return out;
  }, [year, from, to]);
  const grid = useMemo(() => new Map(days.map((x) => [x.col * 7 + x.row, x])), [days]);
  const months = Array.from({ length: 12 }, (_, m) => ({ m, col: Math.floor(Math.round((new Date(year, m, 1).getTime() - mon) / DAY) / 7) }));

  const at = (e: PointerEvent | MouseEvent) => {
    const box = (e.currentTarget as SVGElement).getBoundingClientRect();
    const col = Math.floor((e.clientX - box.left - L) / cell), row = Math.floor((e.clientY - box.top - T) / cell);
    return col >= 0 && row >= 0 && row < 7 ? grid.get(col * 7 + row) : undefined;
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

  return (
    <div ref={ref} class={`cal-year${extra ? ' ' + extra : ''}`}>
      {W > 0 && (
        <svg
          width={w} height={h} role="img" aria-label={label} class={onPick ? 'picks' : undefined}
          onPointerMove={over} onPointerDown={down} onClick={click}
          onPointerLeave={(e: PointerEvent) => e.pointerType === 'mouse' && hideTip()}
        >
          <text x={0} y={15} class="cal-y">{year}{note && <tspan class="cal-note" dx={8}>{note}</tspan>}</text>
          {months.map(({ m, col }) => col >= 0 && col < COLS - 2 && <text x={L + col * cell} y={T - 6} class="tick">{monthShort(year, m)}</text>)}
          {[0, 2, 4].map((row) => <text x={0} y={T + row * cell + cell - 2} class="tick">{WEEKDAYS[row]}</text>)}
          {days.map((x) => (
            <rect
              x={L + x.col * cell} y={T + x.row * cell} width={cell - gap} height={cell - gap} rx={Math.min(3, cell / 4)}
              class={x.key === picked ? `${cls(x.key)} on` : cls(x.key)}
            />
          ))}
        </svg>
      )}
    </div>
  );
}
