// Drawn glyphs for the picker's equipment tiles (EquipPicker.tsx): each piece as you'd recognise it in a gym — plates
// on a bar, a kettlebell's handle, a cable's pulley and handle — where the general icon set only has stand-ins. 24 × 24,
// lines in the text's colour, so they sit with the Tabler icons around them.
import type { JSX } from 'preact';
import type { Equip } from '../../lib/fitness';

type Glyph = Equip | 'any';

const G: Record<Glyph, JSX.Element> = {
  any: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="2" />
      <rect x="13" y="4" width="7" height="7" rx="2" />
      <rect x="4" y="13" width="7" height="7" rx="2" />
      <rect x="13" y="13" width="7" height="7" rx="2" />
    </>
  ),
  body: (
    <>
      <circle cx="12" cy="4.6" r="2.1" />
      <path d="M6.5 9.6 12 8.4l5.5 1.2M12 8.4v6.2M12 14.6l-3.2 6M12 14.6l3.2 6" />
    </>
  ),
  dumbbell: (
    <>
      <rect x="6.6" y="6.8" width="2.8" height="10.4" rx="1" />
      <rect x="14.6" y="6.8" width="2.8" height="10.4" rx="1" />
      <rect x="3.6" y="9.2" width="3" height="5.6" rx="1" />
      <rect x="17.4" y="9.2" width="3" height="5.6" rx="1" />
      <path d="M9.4 12h5.2M2 12h1.6M20.4 12H22" />
    </>
  ),
  barbell: (
    <>
      <path d="M1.5 12h3M9.4 12h5.2M19.5 12h3" />
      <rect x="4.5" y="5.5" width="2.6" height="13" rx="1" />
      <rect x="7.1" y="8" width="2.3" height="8" rx="0.8" />
      <rect x="16.9" y="5.5" width="2.6" height="13" rx="1" />
      <rect x="14.6" y="8" width="2.3" height="8" rx="0.8" />
    </>
  ),
  ezbar: (
    <>
      <rect x="3.4" y="7" width="2.6" height="10" rx="1" />
      <rect x="18" y="7" width="2.6" height="10" rx="1" />
      <path d="M1.6 12h1.8M20.6 12h1.8M6 12h2.2l1.3-2.2 1.4 2.2h2.2l1.4-2.2 1.3 2.2H18" />
    </>
  ),
  kettlebell: (
    <>
      <path d="M8.6 10V7.6a3.4 3.4 0 0 1 6.8 0V10" />
      <path d="M7.4 20.2a6.2 6.2 0 1 1 9.2 0z" />
    </>
  ),
  machine: (
    <>
      <path d="M4.5 21V3.5M19.5 21V3.5M3 3.5h18M12 3.5v6.2" />
      <rect x="8" y="9.7" width="8" height="2.6" rx="0.6" />
      <rect x="8" y="13.4" width="8" height="2.6" rx="0.6" />
      <rect x="8" y="17.1" width="8" height="2.6" rx="0.6" />
    </>
  ),
  cable: (
    <>
      <circle cx="12" cy="4.6" r="2.4" />
      <path d="M12 7v7.4M8.2 20.2 12 14.4l3.8 5.8z" />
    </>
  ),
  bands: (
    <>
      <path d="M3 6.4h4.4M16.6 6.4H21" />
      <path d="M5.2 6.4c0 7 2.8 12 6.8 12s6.8-5 6.8-12" />
    </>
  ),
  medball: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M3.8 10.4c5.4 1.8 11 1.8 16.4 0M12 3.6c-2.6 2.6-3.6 5.4-3.4 8.4M12 20.4c2.6-2.6 3.6-5.4 3.4-8.4" />
    </>
  ),
  ball: (
    <>
      <circle cx="12" cy="11" r="8.6" />
      <path d="M7.4 8.2a5.4 5.4 0 0 1 4-2.8M7.6 21.6h8.8" />
    </>
  ),
  foam: (
    <>
      <ellipse cx="6" cy="12" rx="2.6" ry="5.4" />
      <path d="M6 6.6h12a2.6 5.4 0 0 1 0 10.8H6M10.2 9.4v5.2M14.2 9.4v5.2" />
    </>
  ),
  other: (
    <>
      <circle cx="6" cy="12" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="18" cy="12" r="1.4" />
    </>
  ),
};

/** A piece of equipment's glyph (or "any", four tiles). */
export function EquipGlyph({ equip, size = 24 }: { equip: Glyph; size?: number }) {
  return (
    <svg
      class="eq-glyph"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={1.6}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {G[equip]}
    </svg>
  );
}
