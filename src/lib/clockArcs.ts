import { addDays, dateKey } from './dates';
import { TASK_COLORS, isDone, occursOn, type State } from './tasks';

/** A scheduled block, placed on the 12-hour dial. Angles are degrees clockwise from 12. */
export type ClockArc = {
  key: string;
  title: string;
  color: string;
  start: number;
  /** 0 for a task with no end time (drawn as a dot). */
  span: number;
  done: boolean;
  /** How much of the block has passed: 0 = still to come, 1 = over, in between = happening now. */
  progress: number;
  /** The task's own times, in minutes from midnight, for showing to the user. */
  time: number;
  endTime: number | null;
};

const DAY = 24 * 60;
const HALF = 12 * 60;

/** Minutes → dial angle (the dial repeats every 12 hours). */
const angle = (minutes: number) => (((minutes * 0.5) % 360) + 360) % 360;

type Block = {
  key: string;
  title: string;
  color: string;
  done: boolean;
  start: number;
  end: number;
  time: number;
  endTime: number | null;
};

/** Every timed block from yesterday to tomorrow, in minutes relative to today's midnight. */
function blocks(state: State, now: Date): Block[] {
  const out: Block[] = [];
  for (const offset of [-1, 0, 1]) {
    const key = dateKey(addDays(now, offset));
    for (const task of state.tasks) {
      if (task.time === null || !occursOn(task, key)) continue;
      const start = offset * DAY + task.time;
      const end =
        task.endTime === null
          ? start
          : offset * DAY + task.endTime + (task.endTime <= task.time ? DAY : 0);
      out.push({
        key: `${task.id}-${offset}`,
        title: task.title,
        color: TASK_COLORS[task.color],
        done: isDone(state, task.id, key),
        start,
        end,
        time: task.time,
        endTime: task.endTime,
      });
    }
  }
  return out;
}

/** Does [a, a+aSpan] overlap [b, b+bSpan] on the circle? Dots count as a 1° span. */
function overlaps(a: number, aSpan: number, b: number, bSpan: number) {
  const d = (((b - a) % 360) + 360) % 360;
  return d < Math.max(aSpan, 1) || 360 - d < Math.max(bSpan, 1);
}

function toArc(b: Block, from: number, to: number, nowMin: number): ClockArc {
  const length = b.end - b.start;
  return {
    key: b.key,
    title: b.title,
    color: b.color,
    done: b.done,
    time: b.time,
    endTime: b.endTime,
    start: angle(from),
    span: b.start === b.end ? 0 : Math.min((to - from) * 0.5, 359.5),
    progress:
      length <= 0
        ? Number(b.start < nowMin)
        : Math.min(1, Math.max(0, (nowMin - from) / (to - from))),
  };
}

/**
 * What the dial shows, each task as a single arc:
 * - the block happening now, and every block still to come today (plus, late in the day,
 *   tomorrow's within the next 12 hours). A 12-hour face puts 9 AM and 9 PM in the same
 *   place, so when two of them would land on the same spot, the sooner one wins;
 * - today's earlier blocks, faintly, wherever they don't clash with something still to come.
 */
export function arcsForClock(state: State, now: Date): ClockArc[] {
  const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const all = blocks(state, now);

  // Everything happening now or still to come, soonest first.
  const until = Math.max(DAY, nowMin + HALF);
  const coming = all
    .filter((b) => (b.start === b.end ? b.start >= nowMin : b.end > nowMin) && b.start < until)
    .filter((b) => b.start >= nowMin - HALF)
    .sort((a, b) => a.start - b.start);

  const ahead: ClockArc[] = [];
  const placed: { b: Block; arc: ClockArc }[] = [];
  for (const b of coming) {
    // A block can't take more than one trip round the face.
    const arc = toArc(b, b.start, Math.min(b.end, b.start + HALF), nowMin);
    // Skip it only if it lands on a sooner block from the other half of the day;
    // blocks that really do overlap in time are both drawn.
    const clash = placed.some(
      (p) =>
        overlaps(arc.start, arc.span, p.arc.start, p.arc.span) &&
        !(b.start < p.b.end && p.b.start < b.end),
    );
    if (clash) continue;
    placed.push({ b, arc });
    ahead.push(arc);
  }

  const earlier: ClockArc[] = [];
  const since = Math.max(0, nowMin - HALF); // today only, at most 12 hours back
  for (const b of all) {
    const over = b.start === b.end ? b.start < nowMin : b.end <= nowMin;
    if (!over || b.start < since) continue;
    const arc = toArc(b, b.start, b.end, nowMin);
    if (!ahead.some((u) => overlaps(arc.start, arc.span, u.start, u.span))) earlier.push(arc);
  }

  // Earlier blocks first, so the ones still to come draw on top.
  return [...earlier, ...ahead];
}

export type Slot = {
  title: string;
  color: string;
  time: number;
  endTime: number | null;
  /** True when it starts tomorrow rather than today. */
  tomorrow: boolean;
};

/** The task happening now (if any) and the next one to start, skipping ones already ticked off. */
export function nowAndNext(state: State, now: Date): { current: Slot | null; next: Slot | null } {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const open = blocks(state, now).filter((b) => !b.done);
  const slot = (b: Block | undefined): Slot | null =>
    b
      ? { title: b.title, color: b.color, time: b.time, endTime: b.endTime, tomorrow: b.start >= DAY }
      : null;

  const current = open
    .filter((b) => b.start <= nowMin && nowMin < b.end)
    .sort((a, b) => b.start - a.start)[0];
  const next = open.filter((b) => b.start > nowMin).sort((a, b) => a.start - b.start)[0];
  return { current: slot(current), next: slot(next) };
}
