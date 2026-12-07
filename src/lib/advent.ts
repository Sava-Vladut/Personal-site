// The Christmas advent calendar: a door a day from 1 to 24 December. The first week's doors are push-ups (done once the
// push-ups logged that day, counted by the camera, in a workout or ticked by hand, reach the door's number); from
// 8 December each door is a power workout instead, done once that day's finished workouts add up to its ⚡. The power
// doors climb from 70% of your usual workout to 150% on Christmas Eve.

/** The push-ups behind the first week's doors, 1 to 7 December. */
export const ADVENT_PUSHUPS = [20, 30, 10, 40, 25, 50, 20];
/** The first door that asks for power. */
export const FIRST_POWER = ADVENT_PUSHUPS.length + 1;
/** What the first and the last power door ask, as shares of your usual workout. */
const RAMP_FROM = 0.7, RAMP_TO = 1.5;
/** Your usual workout, ⚡, until there are enough workouts to tell; and the bounds it's kept within. */
export const DEFAULT_USUAL = 200;
const USUAL_MIN = 60, USUAL_MAX = 3000;
/** The days before the first power door whose workouts set your usual one, and how many it needs. */
const USUAL_DAYS = 28, USUAL_ENOUGH = 3;

/** The December the calendar is for: this year's from 1 December, last year's before that (what you did stays up). */
export const adventYear = (today: string) => Number(today.slice(0, 4)) - (today.slice(5, 7) === '12' ? 0 : 1);

const dayKey = (year: number, n: number) => `${year}-12-${String(n).padStart(2, '0')}`;

/** A finished workout, as the calendar sees it: its day (YYYY-MM-DD), its ⚡, and whether it was push-ups alone. */
export interface DayWorkout { day: string; power: number; pushupsOnly: boolean }

/**
 * Your usual workout, ⚡: the median of the real workouts (not push-ups on their own) in the four weeks before the first
 * power door. Only workouts from before it count, so the doors' numbers stay put once the power days start.
 */
export function usualPower(list: DayWorkout[], year: number) {
  const to = dayKey(year, FIRST_POWER);
  const from = new Date(Date.UTC(year, 11, FIRST_POWER - USUAL_DAYS)).toISOString().slice(0, 10);
  const ps = list.filter((w) => !w.pushupsOnly && w.power > 0 && w.day >= from && w.day < to).map((w) => w.power).sort((a, b) => a - b);
  if (ps.length < USUAL_ENOUGH) return DEFAULT_USUAL;
  const mid = ps.length >> 1;
  const median = ps.length % 2 ? ps[mid] : (ps[mid - 1] + ps[mid]) / 2;
  return Math.min(USUAL_MAX, Math.max(USUAL_MIN, median));
}

/** The ⚡ behind each power door, 8 to 24 December: a steady climb, rounded to 10s, each more than the one before. */
export function powerTargets(usual: number) {
  const n = 24 - FIRST_POWER + 1;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = Math.round((usual * (RAMP_FROM + ((RAMP_TO - RAMP_FROM) * i) / (n - 1))) / 10) * 10;
    out.push(Math.max(p, (out[i - 1] ?? 0) + 10));
  }
  return out;
}

/** done; today's, still open; a day gone by (push-ups you can still catch up); a day still to come. */
export type DoorState = 'done' | 'today' | 'missed' | 'ahead';
export interface Door {
  n: number;
  /** YYYY-MM-DD */
  day: string;
  /** Push-ups to do, or ⚡ to earn. */
  kind: 'pushups' | 'power';
  target: number;
  /** Push-ups done, or ⚡ earned, that day. */
  got: number;
  state: DoorState;
}

/** The 24 doors, from the push-ups and ⚡ of each day (by YYYY-MM-DD), your usual workout and today's date. */
export function adventDoors(repsOn: Map<string, number>, powerOn: Map<string, number>, usual: number, today: string): Door[] {
  const year = adventYear(today);
  const power = powerTargets(usual);
  return Array.from({ length: 24 }, (_, i) => {
    const n = i + 1;
    const day = dayKey(year, n);
    const kind = n < FIRST_POWER ? 'pushups' : 'power';
    const target = kind === 'pushups' ? ADVENT_PUSHUPS[i] : power[n - FIRST_POWER];
    const got = (kind === 'pushups' ? repsOn : powerOn).get(day) ?? 0;
    const state: DoorState = got >= target ? 'done' : day === today ? 'today' : day < today ? 'missed' : 'ahead';
    return { n, day, kind, target, got, state };
  });
}
