/** Date helpers. Dates are stored as local "YYYY-MM-DD" keys; times as minutes since midnight. */

const pad = (n: number) => n.toString().padStart(2, '0');

export function dateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

export function minutesNow(d: Date = new Date()): number {
  return d.getHours() * 60 + d.getMinutes();
}

export function formatTime(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const h = h24 % 12 || 12;
  return `${h}:${pad(m)} ${h24 < 12 ? 'AM' : 'PM'}`;
}

/** "8:30 – 9:30 PM", or "11:30 AM – 12:30 PM" when the period changes. */
export function formatRange(start: number, end: number | null): string {
  if (end === null) return formatTime(start);
  const a = formatTime(start);
  const b = formatTime(end);
  const sameHalf = a.slice(-2) === b.slice(-2);
  return `${sameHalf ? a.slice(0, -3) : a} – ${b}`;
}

export function formatDayLabel(d: Date): string {
  const today = dateKey();
  const key = dateKey(d);
  if (key === today) return 'Today';
  if (key === dateKey(addDays(new Date(), 1))) return 'Tomorrow';
  if (key === dateKey(addDays(new Date(), -1))) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long' });
}

export function formatLongDate(d: Date): string {
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

export const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
