import { addDays, dateKey } from '@/lib/dates';
import { isDone, tasksForDay, type State } from '@/lib/tasks';

/** Weeks start on Monday. */
export const WEEK_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

export const weekDays = (start: Date) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

export type DayStats = { total: number; done: number };

export function dayStats(state: State, key: string): DayStats {
  const list = tasksForDay(state.tasks, key);
  return { total: list.length, done: list.filter((t) => isDone(state, t.id, key)).length };
}

/** "YYYY-MM" */
export const monthKey = (d: Date) => dateKey(d).slice(0, 7);

export function fromMonthKey(key: string): Date {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1);
}

/** The month's days, with leading blanks so the first lands under its weekday (Monday first). */
export function monthGrid(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  return [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => new Date(year, month, i + 1)),
  ];
}

/** Done share of the days up to today in a range (null when nothing was planned). */
export function doneShare(state: State, days: Date[], today: string): number | null {
  let total = 0;
  let done = 0;
  for (const d of days) {
    const key = dateKey(d);
    if (key > today) continue;
    const s = dayStats(state, key);
    total += s.total;
    done += s.done;
  }
  return total ? done / total : null;
}

export const shortDate = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
