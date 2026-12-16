import { dateKey, fromKey } from './dates';
import { periodEnd, type Period } from './vision';

/** A spending limit for one day, week, month or year. */
export type Budget = { id: string; period: Period; endsAt: number; amount: number };

/**
 * Money in or planned:
 * - spent: `day` is set (the day it was spent); `planned` says whether it was on the plan.
 * - planned, not paid yet: `day` is null; `period` + `endsAt` say which plan it's on.
 */
export type Entry = {
  id: string;
  amount: number;
  note: string;
  day: string | null;
  planned: boolean;
  period: Period | null;
  endsAt: number | null;
  createdAt: number;
};

export type BudgetRow = { id: string; period: Period; ends_at: number; amount: number };
export type EntryRow = {
  id: string;
  amount: number;
  note: string;
  day: string | null;
  planned: boolean;
  period: Period | null;
  ends_at: number | null;
  created_at: number;
};

export const budgetFromRow = (r: BudgetRow): Budget => ({
  id: r.id,
  period: r.period,
  endsAt: Number(r.ends_at),
  amount: Number(r.amount),
});
export const budgetToRow = (b: Budget): BudgetRow => ({ id: b.id, period: b.period, ends_at: b.endsAt, amount: b.amount });

export const entryFromRow = (r: EntryRow): Entry => ({
  id: r.id,
  amount: Number(r.amount),
  note: r.note,
  day: r.day,
  planned: r.planned,
  period: r.period,
  endsAt: r.ends_at === null ? null : Number(r.ends_at),
  createdAt: Number(r.created_at),
});
export const entryToRow = (e: Entry): EntryRow => ({
  id: e.id,
  amount: e.amount,
  note: e.note,
  day: e.day,
  planned: e.planned,
  period: e.period,
  ends_at: e.endsAt,
  created_at: e.createdAt,
});

const HALF_DAY = 12 * 60 * 60 * 1000;
const near = (a: number, b: number) => Math.abs(a - b) < HALF_DAY;

/** Is this day inside the period that ends at `endsAt`? */
export const dayIn = (day: string, period: Period, endsAt: number) => near(periodEnd(period, fromKey(day)), endsAt);

export const budgetFor = (budgets: Budget[], period: Period, endsAt: number) =>
  budgets.find((b) => b.period === period && near(b.endsAt, endsAt)) ?? null;

/** Everything spent in the period, newest first. */
export const spentIn = (entries: Entry[], period: Period, endsAt: number) =>
  entries
    .filter((e) => e.day !== null && dayIn(e.day, period, endsAt))
    .sort((a, b) => (a.day === b.day ? b.createdAt - a.createdAt : a.day! < b.day! ? 1 : -1));

/** Items on this period's plan (paid or not). */
export const plannedFor = (entries: Entry[], period: Period, endsAt: number) =>
  entries
    .filter((e) => e.planned && e.period === period && e.endsAt !== null && near(e.endsAt, endsAt))
    .sort((a, b) => a.createdAt - b.createdAt);

export const total = (entries: Entry[]) => entries.reduce((sum, e) => sum + e.amount, 0);

export type Bucket = { key: string; label: string; long: string; amount: number; isNow: boolean };

/** Spending split into days (week, month) or months (year), for the chart. */
export function buckets(period: Period, endsAt: number, spent: Entry[], today: Date): Bucket[] {
  const last = new Date(endsAt - 1);
  const todayKey = dateKey(today);
  if (period === 'week' || period === 'month') {
    const count = period === 'week' ? 7 : last.getDate();
    const first = new Date(last.getFullYear(), last.getMonth(), last.getDate() - count + 1);
    return Array.from({ length: count }, (_, i) => {
      const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
      const key = dateKey(d);
      return {
        key,
        label: period === 'week' ? d.toLocaleDateString(undefined, { weekday: 'narrow' }) : String(d.getDate()),
        long: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
        amount: total(spent.filter((e) => e.day === key)),
        isNow: key === todayKey,
      };
    });
  }
  if (period === 'year') {
    const y = last.getFullYear();
    return Array.from({ length: 12 }, (_, m) => {
      const d = new Date(y, m, 1);
      const prefix = `${y}-${String(m + 1).padStart(2, '0')}`;
      return {
        key: prefix,
        label: d.toLocaleDateString(undefined, { month: 'narrow' }),
        long: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        amount: total(spent.filter((e) => e.day!.startsWith(prefix))),
        isNow: today.getFullYear() === y && today.getMonth() === m,
      };
    });
  }
  return [];
}

/** The day a new spend should default to: today if it's in the period, else the period's first day. */
export function defaultDay(period: Period, endsAt: number, today: Date): string {
  if (dayIn(dateKey(today), period, endsAt)) return dateKey(today);
  const last = new Date(endsAt - 1);
  switch (period) {
    case 'day':
      return dateKey(last);
    case 'week':
      return dateKey(new Date(last.getFullYear(), last.getMonth(), last.getDate() - 6));
    case 'month':
      return dateKey(new Date(last.getFullYear(), last.getMonth(), 1));
    case 'year':
      return dateKey(new Date(last.getFullYear(), 0, 1));
  }
}

/** "Friday, 11 December", "7 – 13 December", "1 – 31 December 2026", "January – December 2026". */
export function rangeText(period: Period, endsAt: number): string {
  const last = new Date(endsAt - 1);
  const dm = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  switch (period) {
    case 'day':
      return last.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    case 'week':
      return `${dm(new Date(last.getFullYear(), last.getMonth(), last.getDate() - 6))} – ${dm(last)} ${last.getFullYear()}`;
    case 'month':
      return `1 – ${last.getDate()} ${last.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`;
    case 'year':
      return `January – December ${last.getFullYear()}`;
  }
}
