// The Christmas push-up advent calendar: a door a day from 1 to 24 December, each with the push-ups to do that day
// (1,000 in all). A door is done once the push-ups logged that day, counted by the camera, in a workout or ticked by
// hand, reach its number.

/** The push-ups behind each door, 1 to 24 December. */
export const ADVENT = [20, 30, 10, 40, 25, 50, 20, 35, 60, 30, 40, 20, 50, 30, 70, 20, 60, 40, 80, 30, 60, 25, 55, 100];
export const ADVENT_TOTAL = ADVENT.reduce((a, b) => a + b, 0);

/** The December the calendar is for: this year's from 1 December, last year's before that (what you did stays up). */
export const adventYear = (today: string) => Number(today.slice(0, 4)) - (today.slice(5, 7) === '12' ? 0 : 1);

/** done; today's, still open; a day gone by you can still catch up; a day still to come. */
export type DoorState = 'done' | 'today' | 'missed' | 'ahead';
export interface Door {
  n: number;
  /** YYYY-MM-DD */
  day: string;
  target: number;
  /** Push-ups done that day. */
  reps: number;
  state: DoorState;
}

/** The 24 doors, from the push-ups done on each day (`repsOn`, by YYYY-MM-DD) and today's date. */
export function adventDoors(repsOn: Map<string, number>, today: string): Door[] {
  const year = adventYear(today);
  return ADVENT.map((target, i) => {
    const day = `${year}-12-${String(i + 1).padStart(2, '0')}`;
    const reps = repsOn.get(day) ?? 0;
    const state: DoorState = reps >= target ? 'done' : day === today ? 'today' : day < today ? 'missed' : 'ahead';
    return { n: i + 1, day, target, reps, state };
  });
}
