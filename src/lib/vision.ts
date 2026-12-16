import AsyncStorage from '@react-native-async-storage/async-storage';

export type Period = 'day' | 'week' | 'month' | 'year';

export type VisionItem = {
  id: string;
  /** Storage path (<user>/<id>.<ext>) with sync, or a local file / data URL without. */
  path: string;
  period: Period;
  /** When the day, week, month or year it was added for ends (ms). */
  endsAt: number;
  width: number;
  height: number;
  /** Kept on purpose after its period ended. */
  kept: boolean;
  createdAt: number;
};

export const PERIODS: { key: Period; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
];

/** End of the current day / week (Monday to Sunday) / month / year, in local time. */
export function periodEnd(period: Period, from: Date = new Date()): number {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  switch (period) {
    case 'day':
      d.setDate(d.getDate() + 1);
      break;
    case 'week': {
      const daysToMonday = ((8 - d.getDay()) % 7) || 7;
      d.setDate(d.getDate() + daysToMonday);
      break;
    }
    case 'month':
      d.setDate(1);
      d.setMonth(d.getMonth() + 1);
      break;
    case 'year':
      d.setMonth(0, 1);
      d.setFullYear(d.getFullYear() + 1);
      break;
  }
  return d.getTime();
}

export type PeriodView = {
  /** When this day / week / month / year ends (ms): photos added to it keep this. */
  endsAt: number;
  /** "Today", "Last week", "March 2027", "2027", … */
  label: string;
  /** "Clears at the end of the day", "Ended · Monday, 7 December", … */
  note: string;
  /** Already over: view only. */
  past: boolean;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const sameYear = (a: Date, b: Date) => a.getFullYear() === b.getFullYear();

/** The day, week, month or year that contains `anchor`, described relative to now. */
export function periodAt(period: Period, anchor: Date, now: Date = new Date()): PeriodView {
  const endsAt = periodEnd(period, anchor);
  const currentEnd = periodEnd(period, now);
  const end = new Date(endsAt);
  const last = new Date(endsAt - 1);
  const past = endsAt < currentEnd;
  // How many days / weeks / months / years away (0 = the current one).
  let steps: number;
  switch (period) {
    case 'day':
    case 'week':
      steps = Math.round((endsAt - currentEnd) / (period === 'day' ? DAY_MS : 7 * DAY_MS));
      break;
    case 'month':
      steps = (last.getFullYear() - now.getFullYear()) * 12 + last.getMonth() - now.getMonth();
      break;
    case 'year':
      steps = last.getFullYear() - now.getFullYear();
      break;
  }

  let label: string;
  let note: string;
  const ended = `Ended · ${describePeriod({ period, endsAt } as VisionItem)}`;
  switch (period) {
    case 'day': {
      const full = last.toLocaleDateString(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        ...(sameYear(last, now) ? {} : { year: 'numeric' }),
      });
      label = steps === -1 ? 'Yesterday' : steps === 0 ? 'Today' : steps === 1 ? 'Tomorrow' : full;
      note = past ? `Ended · ${full}` : steps === 0 ? 'Clears at the end of the day' : `${full} · clears at the end of the day`;
      break;
    }
    case 'week': {
      const monday = new Date(last.getFullYear(), last.getMonth(), last.getDate() - 6);
      const start = monday.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
      label = steps === -1 ? 'Last week' : steps === 0 ? 'This week' : steps === 1 ? 'Next week' : `Week of ${start}`;
      note = past ? ended : `From ${start} · clears on Monday ${end.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`;
      break;
    }
    case 'month': {
      const name = last.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      label = steps === -1 ? 'Last month' : steps === 0 ? 'This month' : steps === 1 ? 'Next month' : name;
      note = past ? `Ended · ${name}` : `${name} · clears on 1 ${end.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`;
      break;
    }
    case 'year':
      label = String(last.getFullYear());
      note = past ? `Ended · ${last.getFullYear()}` : `Clears on 1 January ${end.getFullYear()}`;
      break;
  }
  return { endsAt, label, note, past };
}

/** Short tag for a polaroid on the mixed board: "11 Dec", "Week · 7 Dec", "Dec 2026", "2027". */
export function periodTag(item: VisionItem): string {
  const last = new Date(item.endsAt - 1);
  switch (item.period) {
    case 'day':
      return last.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    case 'week': {
      const monday = new Date(last.getFullYear(), last.getMonth(), last.getDate() - 6);
      return `Week · ${monday.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
    }
    case 'month':
      return last.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
    case 'year':
      return String(last.getFullYear());
  }
}

/** Does an item belong to the period ending at `endsAt`? (Loose, so a time-zone change doesn't hide it.) */
export const inPeriod = (item: VisionItem, period: Period, endsAt: number) =>
  item.period === period && Math.abs(item.endsAt - endsAt) < 12 * 60 * 60 * 1000;

/** Which stretch of time an item belonged to: "Tuesday, 8 December", "the week of 1 December", … */
export function describePeriod(item: VisionItem): string {
  const last = new Date(item.endsAt - 1);
  switch (item.period) {
    case 'day':
      return last.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    case 'week': {
      const monday = new Date(last.getFullYear(), last.getMonth(), last.getDate() - 6);
      return `the week of ${monday.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`;
    }
    case 'month':
      return last.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    case 'year':
      return String(last.getFullYear());
  }
}

export const isExpired = (item: VisionItem, now = Date.now()) => !item.kept && item.endsAt <= now;

// A copy of the list on the device, so the board shows instantly and offline.
const cacheKey = (owner: string) => `kairos/vision/v1/${owner}`;

export async function loadCached(owner: string): Promise<VisionItem[]> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(owner));
    return raw ? (JSON.parse(raw) as VisionItem[]) : [];
  } catch {
    return [];
  }
}

export async function saveCached(owner: string, items: VisionItem[]) {
  await AsyncStorage.setItem(cacheKey(owner), JSON.stringify(items));
}

export type VisionRow = {
  id: string;
  path: string;
  period: Period;
  ends_at: number;
  width: number;
  height: number;
  kept: boolean;
  created_at: number;
};

export const fromRow = (r: VisionRow): VisionItem => ({
  id: r.id,
  path: r.path,
  period: r.period,
  endsAt: Number(r.ends_at),
  width: r.width,
  height: r.height,
  kept: r.kept,
  createdAt: Number(r.created_at),
});

export const toRow = (i: VisionItem): Omit<VisionRow, never> => ({
  id: i.id,
  path: i.path,
  period: i.period,
  ends_at: i.endsAt,
  width: i.width,
  height: i.height,
  kept: i.kept,
  created_at: i.createdAt,
});

/** File extension and content type for a picked photo. */
export function imageType(mime: string | undefined, fileName?: string | null) {
  const fromName = fileName?.split('.').pop()?.toLowerCase();
  const type = mime?.startsWith('image/') ? mime : fromName === 'png' ? 'image/png' : 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : type === 'image/gif' ? 'gif' : type === 'image/heic' ? 'heic' : 'jpg';
  return { type, ext };
}
