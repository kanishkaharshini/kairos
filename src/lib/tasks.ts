import AsyncStorage from '@react-native-async-storage/async-storage';

import { dateKey, fromKey, minutesNow } from './dates';

export type Repeat = 'once' | 'daily' | 'weekdays' | 'custom';

/** Soft colours for a task's arc on the clock. */
export const TASK_COLORS = {
  amber: '#E3B04B',
  sage: '#7D9A84',
  sky: '#6FA3C7',
  rose: '#D98C8C',
  lavender: '#9C8CC9',
  sand: '#BFA27A',
} as const;

export type TaskColor = keyof typeof TASK_COLORS;

export type Task = {
  id: string;
  title: string;
  /** Start, in minutes since midnight, or null for "anytime". */
  time: number | null;
  /** End, in minutes since midnight. Earlier than `time` means it runs past midnight. */
  endTime: number | null;
  /** Key into TASK_COLORS; used for the arc on the clock. */
  color: TaskColor;
  repeat: Repeat;
  /** Days of week for 'custom' (0 = Sunday … 6 = Saturday). */
  days: number[];
  /** The day for 'once'; the start day for repeating tasks. */
  date: string;
  /** Minutes before `time` to remind; null = no reminder. */
  reminder: number | null;
  /** Scheduled notification ids, so they can be cancelled. */
  notificationIds: string[];
  createdAt: number;
};

export type TaskDraft = Omit<Task, 'id' | 'notificationIds' | 'createdAt'>;

export type State = {
  tasks: Task[];
  /** dateKey → ids of tasks completed that day. */
  done: Record<string, string[]>;
};

export const EMPTY_STATE: State = { tasks: [], done: {} };

const STORAGE_KEY = 'kairos/state/v1';

export async function loadState(): Promise<State> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<State>;
    // Tasks saved before end times and colours existed get sensible defaults.
    const tasks = (parsed.tasks ?? []).map((t) => ({
      ...t,
      endTime: t.endTime ?? null,
      color: t.color && t.color in TASK_COLORS ? t.color : 'amber',
    }));
    return { tasks, done: parsed.done ?? {} };
  } catch {
    return EMPTY_STATE;
  }
}

export async function saveState(state: State): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or unavailable; keep running with in-memory state.
  }
}

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Days a task repeats on (0 = Sunday), or null when it isn't weekly-shaped. */
export function repeatDays(task: Pick<Task, 'repeat' | 'days'>): number[] | null {
  if (task.repeat === 'weekdays') return [1, 2, 3, 4, 5];
  if (task.repeat === 'custom') return task.days;
  return null;
}

export function occursOn(task: Task, key: string): boolean {
  if (task.repeat === 'once') return task.date === key;
  if (key < task.date) return false;
  if (task.repeat === 'daily') return true;
  return (repeatDays(task) ?? []).includes(fromKey(key).getDay());
}

export function isDone(state: State, taskId: string, key: string): boolean {
  return state.done[key]?.includes(taskId) ?? false;
}

export function setDone(state: State, taskId: string, key: string, value: boolean): State {
  const current = state.done[key] ?? [];
  const has = current.includes(taskId);
  if (has === value) return state;
  const next = value ? [...current, taskId] : current.filter((id) => id !== taskId);
  return { ...state, done: { ...state.done, [key]: next } };
}

/** Tasks for a day: timed ones by time, then the "anytime" ones by creation. */
export function tasksForDay(tasks: Task[], key: string): Task[] {
  return tasks
    .filter((t) => occursOn(t, key))
    .sort((a, b) => {
      if (a.time === null && b.time === null) return a.createdAt - b.createdAt;
      if (a.time === null) return 1;
      if (b.time === null) return -1;
      return a.time - b.time;
    });
}

/** The next timed, unfinished task later today. */
export function nextUpcoming(state: State, now: Date = new Date()): Task | null {
  const key = dateKey(now);
  const mins = minutesNow(now);
  return (
    tasksForDay(state.tasks, key).find(
      (t) => t.time !== null && t.time >= mins && !isDone(state, t.id, key),
    ) ?? null
  );
}

export function describeRepeat(task: Pick<Task, 'repeat' | 'days'>): string {
  switch (task.repeat) {
    case 'once':
      return 'Once';
    case 'daily':
      return 'Every day';
    case 'weekdays':
      return 'Weekdays';
    case 'custom': {
      const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      return [...task.days].sort().map((d) => names[d]).join(', ');
    }
  }
}
