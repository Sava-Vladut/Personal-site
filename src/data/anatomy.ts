// The exercise picker's body (components/workout/MusclePicker.tsx): a finer, more anatomical figure than the body map's
// (data/bodymap.ts), in a 200 × 400 box, front and back. Each of the 17 muscles the exercises are tagged with is drawn as
// the real muscles that make it up — the shoulders are the delts' heads, the quads three of their four, the middle back
// the lower traps, the rhomboids' cover and the muscles on the shoulder blade — so it reads as a body, and a tap on any
// part picks the whole group. Shapes are drawn on the left as you look at it and mirrored, as in the body map.
import { MUSCLES, type Muscle } from '../lib/fitness';
import { flip, loop, pair, parse, type Pt } from './bodymap';

const W = 200;
const r = (n: number) => Math.round(n * 10) / 10;

/** An open curve through the points (Catmull-Rom), for the fine lines drawn over the muscles. */
function line(ps: Pt[]): string {
  const n = ps.length;
  const at = (i: number) => ps[Math.max(0, Math.min(n - 1, i))];
  let d = `M${r(ps[0][0])} ${r(ps[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const a = at(i - 1), p = ps[i], q = ps[i + 1], b = at(i + 2);
    d += `C${r(p[0] + (q[0] - a[0]) / 6)} ${r(p[1] + (q[1] - a[1]) / 6)} ${r(q[0] - (b[0] - p[0]) / 6)} ${r(q[1] - (b[1] - p[1]) / 6)} ${r(q[0])} ${r(q[1])}`;
  }
  return d;
}
/** Lines on the left and their mirror images. */
const lines = (ls: string[]) => ls.map((s) => { const ps = parse(s); return line(ps) + line(flip(ps, W)); }).join('');
/** Shapes on the middle line, drawn whole (not mirrored). */
const whole = (shapes: string[]) => shapes.map((s) => loop(parse(s))).join('');

/* ---------- the silhouette ---------- */

// Its left half, from the crown down round the ear and the jaw, along the shoulder, down the outside of the arm, round
// the hand, up the inside of the arm to the armpit, down the side and the leg, round the foot and up the inside to the
// crotch. `crotch` is where the legs part: from behind, the buttocks hang lower than the crotch seen from the front.
const half = (crotch: string) => `
  100,8 91,9.6 84.6,14 81.4,21 80.6,29 81,36! 78.8,37.4 78.4,42.4 80,47 82.4,48.6! 84,54 87,58.6 90,61.4!
  89.6,68 87,72 80,75.4 70,78.6 61,81.6 54.6,85.6 49.4,92 46.4,100 45,109 43.6,118 41.4,128 39.6,138 38.2,148
  36.6,157 34.6,166 32.4,177 30.2,190 28.8,200 28,206! 25.6,212 23.2,220 21.6,229 21.4,237 23,244.6 26.4,249.4
  30.4,249.8 33,245.6 34,238.6 34.8,231 36.2,223 37.4,215 38.4,208! 41,199 44.4,187 47.8,175 50.8,164 53,155
  54.6,148 56.4,140 58.2,131 59.8,122 61,115! 62.6,124 63.8,136 64.6,148 65.2,160 64.6,171 63,182 61.6,193
  61,205 61.2,218 62,232 63.4,246 65.4,260 67.4,272 68.6,284! 67.8,295 66.2,306 64.8,318 65.4,331 68.2,345
  71.2,359 73,369! 71,377 68.8,385 70,391.6 75.6,394.4 84,394.6 91.4,393 94,388 92.8,380 91,370! 89.4,356
  88.4,340 88,324 89.2,310 90.8,298 91.2,286! 91.6,272 92.8,256 94.4,240 ${crotch}`;
const silhouette = (crotch: string) => {
  const ps = parse(half(crotch));
  return loop([...ps, ...flip(ps.slice(1, -1), W).reverse()]);
};

/* ---------- the front ---------- */

const FRONT: Partial<Record<Muscle, string[]>> = {
  // the sternocleidomastoid, from behind the ear to the top of the breastbone
  neck: ['88.4,61.6 90.4,66.4 93.4,72 96.6,77.4! 94.6,79 91.6,74.8 88.8,69.2 87.4,64'],
  // the top of the trapezius, the slope from the neck to the shoulder
  traps: ['89.4,69.4 90.6,73.4 88.4,76.6 82.4,79 74.6,81 66.6,83! 73,79.4 80,76.6 85.4,73.8 88,71.4'],
  shoulders: [
    // the front head, from the collarbone down to its point on the arm
    '82.6,82.8 74.4,83 66.8,84.8 60.4,87.2 58.4,94 57.4,103 56.8,112.4 55.4,124! 59,121 62.6,113 66.8,104 71.6,95 77.2,88 82,84.6',
    // the side head, the cap of the shoulder
    '57.4,84.8 52.2,88.6 48.6,94.6 46.8,102 46.2,110 45.8,118 48,127! 51.8,119.4 53.6,110 54.6,100 55.6,91.4 57.6,87',
  ],
  chest: [
    // the upper (collarbone) part of the pec
    '97.6,82.4! 97.6,97! 90,97.6 82,99.4 74.4,102.6 67.2,107! 69.4,101.6 73.6,95 79.4,89 84.4,85 90.6,83.2',
    // the lower (breastbone) part, the big fan down to the fold under the chest
    '97.6,99.4! 97.6,121! 93.6,125.6 86.4,127.6 78.6,126.6 71.8,122.6 67.2,116.4 65.4,110.6! 73,104.6 81.6,101.2 90,99.6',
  ],
  biceps: [
    // the biceps itself, down the front of the upper arm
    '55,126.8 51.8,130.4 49,136.4 47.4,143.4 47.2,150.4! 51.4,153.4! 53.4,148 55,140.6 56.8,132.6 56.8,128.6',
    // the brachialis, peeking out beside it
    '45.2,130.4 42.6,134.4 40.8,140 39.8,146 39.6,151.6! 42.4,147 43.8,140.6 45.6,135',
  ],
  forearms: [
    // the brachioradialis, the thumb side
    '40.4,150 37.8,157.4 35.8,166 33.6,177 31.6,189 30.6,197! 34.4,189 38,178 41.6,167 43.6,159.4 44.6,153.6',
    // the wrist flexors, the little-finger side
    '47,155 45.6,161 43.4,169 40.6,179.4 37.8,190.4 36.2,200! 38.6,198 42,189.6 45.4,179 48.8,168.6 51.4,160.6 52.8,155.6 51,153.4',
  ],
  abdominals: [
    // the six blocks and the long one under the navel, either side of the line down the middle
    '90.6,130.4 97.6,129.4! 97.6,143.4! 90.2,144.6 88.2,141 88.2,133.4',
    '89.8,148 97.6,146.8! 97.6,160.6! 90,161.6 87.8,158 87.8,151',
    '89.4,165.2 97.6,164.2! 97.6,178! 89.8,179.2 87.6,175.4 87.6,168.4',
    '89,182.6 97.6,181.6! 97.6,206! 95.2,207.4 92,202.4 89.4,195 87.8,188',
    // the external oblique, from the ribs down to the hip
    '76,135.8 81.4,137.4 85,141.6 86.4,149 86.6,160 86.6,172 86.4,183.4 86,192.6! 80.8,187.4 74.8,182.4 68.4,178.6! 67.4,168.8 66.8,158.4 66.8,148 68.4,141.6 71.8,137.6',
    // the serratus, two fingers on the ribs under the arm
    '64.2,120.6 67.8,121.4 71.6,125! 67.4,126.2 64.4,125',
    '64.8,128.2 69.8,129.4 74,132.6! 68.8,133.6 65.2,132.6',
  ],
  // the tensor fasciae latae, at the outside of the hip
  abductors: ['65.4,186 69.4,183.6 72.4,186.4 72,194.2 69.6,202.2 66.6,209.4! 64.6,202.4 64.2,194'],
  adductors: [
    // the sartorius, the long strap from the hip bone to the inside of the knee
    '73.6,188.6 77.4,192.6 82.2,202 86.4,214.6 89.2,229.6 90.8,245 91.4,259.2 90.6,271.4! 88.4,261.6 86.6,247 84,232.6 80.6,219.4 76.6,206.6 73.4,196.6',
    // the adductors, the inside of the thigh
    '88.4,205 94,207 97.6,211! 96.6,221.4 95.2,231.4 93.6,241.4 92.6,248.6! 91.2,237.2 89.4,225 87,214.2 85.4,208.4',
  ],
  quadriceps: [
    // the rectus femoris, down the middle
    '74,201 77.4,207.2 80.2,218.6 81.8,232.8 82.4,247.2 81.8,260.4 80.4,271! 77.4,263.4 75.2,250.6 73.4,236.6 71.8,222.6 71.2,209.6',
    // the vastus lateralis, the outside
    '67.8,204.8 70,212.6 70.4,225 71.4,238.8 73.4,252.2 76.4,264.6 78.6,273.6! 74,272.8 69.6,265.8 66.6,255.2 64.8,243 64,230 64.2,216.4',
    // the vastus medialis, the teardrop above the knee
    '89.6,251.6 91,259.4 90.6,267.4 88.4,274.4 84.4,278.6! 82.6,274.4 84.4,266.4 86.2,258.6 87.6,253.4',
  ],
  calves: [
    // the tibialis at the front of the shin
    '71.4,300.4 75.8,302.6 77.8,312.6 77.8,326 77,340 77,352 78,362! 74.8,354.6 71.4,342.6 68.6,330 68,317.6 69,307',
    // the inner head of the calf, bulging past the shin
    '85.2,299.8 88.4,305.4 88.6,316.4 87.6,328 86.2,338.4 84.4,346.2! 82.4,336.4 81.8,323.4 82.6,310.4',
    // the soleus below it
    '80.6,329.4 82.6,340 84.4,352.4 84.8,362.4! 81.2,358 79.6,346.6 79.4,336.4',
  ],
};

// The parts that aren't muscles you train, in the body's colour but a shade apart: the kneecaps and the navel.
const FRONT_PARTS = [
  '78.6,276.6 83,276.2 86.8,279.8 87.6,286.6 85.6,292.8 80.8,295 76.6,292.4 75.4,285.4 76.4,279.4',
];
const FRONT_MIDDLE = ['100,168.4 102,170.4 101.4,173.4 100,174.6 98.6,173.4 98,170.4'];

// Fine lines: the collarbones, the edges of the face, fibres on the pecs and delts, the elbow crease and the shin.
const FRONT_LINES = [
  '96,81.6 89,81 81,81.2 72.6,82.6',
  '92.4,90.6 85,93.8 78,98.6',
  '93,108.2 84.4,110.2 76,113.6',
  '93.4,116.8 86,118.8 79.6,120',
  '72,90.4 67.4,98 64.4,108',
  '86.4,56 92,59.8 100,61.4',
  '43.6,153 47.4,154.4 50.4,157',
  '79.4,300 80.2,316 80.2,332',
  '26,236.2 26.4,244.4',
  '29.6,237.2 29.8,246',
  '32.6,236.2 32.4,243.6',
];

/* ---------- the back ---------- */

const BACK: Partial<Record<Muscle, string[]>> = {
  // the splenius, the top of the neck under the skull
  neck: ['91.6,56.8 97.6,55.6! 97.6,64.4! 94,64.4 90.6,62.2'],
  // the upper trapezius, from the skull out to the shoulders
  traps: ['97.6,66.6! 97.6,89! 92,88 85.4,87.6 77.8,86.6 70.6,85.2! 76,80.6 82.2,77.4 86.2,73.4 88,68.6 91.2,65.4 95,66.4'],
  shoulders: [
    // the side and rear heads, the round of the shoulder
    '68.6,86.4 61,86.4 54.6,89.2 50.2,94.6 47.4,102 46.2,110.6 46.4,119.4 49.4,127.4! 53.4,119.6 57,110.6 61,102.4 66,95.6 71.4,90.6',
  ],
  'middle back': [
    // the middle and lower trapezius, the long diamond down the spine
    '97.6,91.2! 97.6,151.4! 94.2,139.6 90.4,126.4 86.8,115 81.8,104.6 76,96.6 73.6,92.4! 80,90 87,89.6 92.8,90',
    // the infraspinatus, on the shoulder blade
    '71.2,98.6 77.4,102.8 82.4,110 85.2,118 84.4,123.4 79.2,124.2 73.8,121 69,114.6 67.8,105.6',
    // the teres major, from the blade's corner to the arm
    '63.4,116.4 69,121.4 75.8,125.6 80.6,128.6! 74.8,130.8 68.8,129.4 64,125.6',
  ],
  triceps: [
    // the outer head
    '51.4,126.4 47.4,130.6 44,136.6 41.8,143.6 41.2,150.6! 46.6,148 48.8,141.4 51,135.4 52.8,130.6',
    // the long head, down the inside
    '56.4,125.6 56.8,132 55.4,140.2 53.4,147.6 50,154.6! 49.6,147 51.4,139 53.4,131.6 54.4,127.4',
  ],
  forearms: [
    '40.4,150 37.8,157.4 35.8,166 33.6,177 31.6,189 30.6,197! 34.4,189 38,178 41.6,167 43.6,159.4 44.6,153.6',
    '47,155 45.6,161 43.4,169 40.6,179.4 37.8,190.4 36.2,200! 38.6,198 42,189.6 45.4,179 48.8,168.6 51.4,160.6 52.8,155.6 51,153.4',
  ],
  // the latissimus, the wings from under the arm down to the waist
  lats: ['63.6,125 67,129.6 73,133.2 80,136.4 86.4,141 91,147 93.6,152.6! 89.6,160.6 83.8,167.8 77.6,173.6 70.2,178.6! 67.6,168.4 66.6,158.2 66,148 64.8,136.6'],
  // the erector spinae, the two ropes either side of the spine
  'lower back': ['93.2,155! 96.8,157.4 97.6,161! 97.6,197.4! 94.2,195.2 91.2,187.4 90,178 90.2,168.4 91,160.6'],
  // the gluteus medius, high on the hip
  abductors: ['70,183 76,180.6 82.4,182 86.6,186! 82.4,190.4 76.4,194.2 70.4,197.8 65.4,198.6! 65.6,190.4'],
  // the gluteus maximus
  glutes: ['86.2,189.8 92.6,193.4 97.6,197.4! 97.6,214.6! 94.4,224.6 88.4,230.2 80.4,232.4 72.4,230.4 66.2,224.6 63.2,215.2 63.6,207.4 66.6,201.4 72.4,197.2 79.6,193'],
  // the adductor magnus, seen high on the inside of the thigh
  adductors: ['91.8,234.6 95.8,232.6! 94.8,242.4 93.4,250.6! 91.4,244.2'],
  hamstrings: [
    // the biceps femoris, the outside
    '68,236.2 73.8,235.6 79,238.8 80.4,250.4 80.2,262.6 78.8,275! 74.6,271.4 70.8,263.6 67.6,253.8 65.8,244',
    // the semitendinosus, the inside
    '82.8,238.6 88.4,236.2! 89.8,243 91,250.4 90.4,262 88,273.4 84,281.6! 82.2,272 81.8,260 82,248',
  ],
  calves: [
    // the outer and inner heads of the gastrocnemius
    '71.8,293.8 77,295.8 80,304.2 80.2,318.4 79,332.2 76.8,342.2! 72.8,336.4 69.6,326.6 67.8,316.4 68,304.4',
    '83.4,293.8 88.2,296 90.4,306 89.4,320.4 87.2,334.4 84.2,344.6! 82.2,336.2 82,322 82.2,308',
    // the soleus, under them both
    '70.4,334.6 74.2,340.4 78.4,346 82.2,348.4 86.6,346.4! 86.4,354.6 84.2,362 80.4,366.6! 76.2,362.2 72.4,354.2 70.4,344.4',
  ],
};

// the Achilles tendons and the bumps of the elbows
const BACK_PARTS = [
  '78.8,367 82.6,366.6 83.4,376 82.8,384! 78.4,384! 77.8,376',
  '43.6,151.8 47.6,152.6 48.6,156.4 45.8,158.6 42.8,156',
];
const BACK_LINES = [
  // the spine, from the neck to the hips (on the middle line, so only once)
  '98,84 98,120 98,160 98,200',
  // the edge of the shoulder blade, the crease under the buttocks, the line between the hamstrings, the back of the knee
  '70.6,96 76.6,98.6 84,96.4',
  '68.4,229.4 78,233.6 90.2,231.2',
  '81.2,244 81.4,262 81.6,276',
  '72.6,286.2 80,288.6 88,286.4',
  '26,236.2 26.4,244.4',
  '29.6,237.2 29.8,246',
  '32.6,236.2 32.4,243.6',
];

/* ---------- finished paths ---------- */

export type Side = 'front' | 'back';
export interface Figure {
  /** The outline, filled with the body's colour. */
  body: string;
  /** The parts that aren't muscles (kneecaps, tendons), a shade apart. */
  parts: string;
  /** Fine definition lines, stroked faintly over the muscles. */
  lines: string;
  /** Each muscle's shapes, both sides in one path, in the order of MUSCLES (also the tab order). */
  muscles: [Muscle, string][];
}

const muscles = (shapes: Partial<Record<Muscle, string[]>>): [Muscle, string][] =>
  MUSCLES.filter((m) => shapes[m]).map((m) => [m, pair(shapes[m]!, W)]);

export const ANATOMY: Record<Side, Figure> = {
  front: {
    body: silhouette('97.2,216 100,206!'),
    parts: pair(FRONT_PARTS, W) + whole(FRONT_MIDDLE),
    lines: lines(FRONT_LINES),
    muscles: muscles(FRONT),
  },
  back: {
    body: silhouette('97.4,226 100,218!'),
    parts: pair(BACK_PARTS, W),
    lines: lines(BACK_LINES.slice(1)) + line(parse(BACK_LINES[0]).map(([, y, c]) => [100, y, c] as Pt)),
    muscles: muscles(BACK),
  },
};

/** The drawing's box. */
export const ANATOMY_VIEW = { w: W, h: 400 };
