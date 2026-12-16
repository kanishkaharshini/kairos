/**
 * Two-way sync with Supabase.
 *
 * Every change is saved locally first, then added to an "outbox" kept on the device.
 * The outbox is sent to the server in order; if the phone is offline it simply waits.
 * A sync sends the outbox, downloads everything, then re-applies anything still unsent,
 * so the server is the shared truth and nothing typed offline is lost.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from './supabase';
import { setDone, type State, type Task, type TaskColor, type Repeat } from './tasks';

export type Op =
  | { type: 'upsert'; task: Task }
  | { type: 'delete'; id: string }
  | { type: 'done'; taskId: string; day: string; value: boolean };

const OUTBOX_KEY = 'kairos/outbox/v1';
const uploadedKey = (userId: string) => `kairos/uploaded/${userId}`;

// ——— Outbox ———

let queue: Op[] | null = null;
let saving: Promise<void> = Promise.resolve();

async function loadOutbox(): Promise<Op[]> {
  if (queue) return queue;
  try {
    const raw = await AsyncStorage.getItem(OUTBOX_KEY);
    queue = raw ? (JSON.parse(raw) as Op[]) : [];
  } catch {
    queue = [];
  }
  return queue;
}

function persistOutbox() {
  const snapshot = JSON.stringify(queue ?? []);
  saving = saving.then(() => AsyncStorage.setItem(OUTBOX_KEY, snapshot)).catch(() => undefined);
  return saving;
}

export async function enqueue(...ops: Op[]): Promise<void> {
  const q = await loadOutbox();
  q.push(...ops);
  await persistOutbox();
}

export async function pendingOps(): Promise<Op[]> {
  return [...(await loadOutbox())];
}

export async function clearOutbox(): Promise<void> {
  queue = [];
  await persistOutbox();
}

// ——— Row mapping ———

type TaskRow = {
  id: string;
  title: string;
  time: number | null;
  end_time: number | null;
  color: string;
  repeat: string;
  days: number[];
  date: string;
  reminder: number | null;
  created_at: number;
};

function toRow(t: Task): TaskRow {
  return {
    id: t.id,
    title: t.title,
    time: t.time,
    end_time: t.endTime,
    color: t.color,
    repeat: t.repeat,
    days: t.days,
    date: t.date,
    reminder: t.reminder,
    created_at: t.createdAt,
  };
}

function fromRow(r: TaskRow): Task {
  return {
    id: r.id,
    title: r.title,
    time: r.time,
    endTime: r.end_time,
    color: r.color as TaskColor,
    repeat: r.repeat as Repeat,
    days: r.days ?? [],
    date: r.date,
    reminder: r.reminder,
    // Reminder ids belong to each device; filled in by the caller.
    notificationIds: [],
    createdAt: Number(r.created_at),
  };
}

// ——— Sending ———

async function send(op: Op): Promise<void> {
  if (!supabase) return;
  if (op.type === 'upsert') {
    const { error } = await supabase.from('tasks').upsert(toRow(op.task));
    if (error) throw error;
  } else if (op.type === 'delete') {
    const { error } = await supabase.from('tasks').delete().eq('id', op.id);
    if (error) throw error;
  } else if (op.value) {
    const { error } = await supabase
      .from('completions')
      .upsert({ task_id: op.taskId, day: op.day }, { onConflict: 'user_id,task_id,day' });
    // A tick on a task deleted elsewhere has nothing to attach to: drop it.
    if (error && error.code !== '23503') throw error;
  } else {
    const { error } = await supabase
      .from('completions')
      .delete()
      .eq('task_id', op.taskId)
      .eq('day', op.day);
    if (error) throw error;
  }
}

let flushing: Promise<boolean> | null = null;

/** Sends queued changes in order. Returns false if something couldn't be sent (e.g. offline). */
export function flush(): Promise<boolean> {
  // One sender at a time, so an op is never sent twice or skipped.
  flushing ??= sendAll().finally(() => {
    flushing = null;
  });
  return flushing;
}

async function sendAll(): Promise<boolean> {
  const q = await loadOutbox();
  while (q.length > 0) {
    try {
      await send(q[0]);
    } catch {
      return false;
    }
    q.shift();
    await persistOutbox();
  }
  return true;
}

// ——— Receiving ———

/** Downloads all of the signed-in person's tasks and ticks. */
export async function pull(): Promise<State | null> {
  if (!supabase) return null;
  const [tasks, completions] = await Promise.all([
    supabase.from('tasks').select('*'),
    supabase.from('completions').select('task_id, day'),
  ]);
  if (tasks.error || completions.error) return null;

  const done: State['done'] = {};
  for (const c of completions.data as { task_id: string; day: string }[]) {
    (done[c.day] ??= []).push(c.task_id);
  }
  return { tasks: (tasks.data as TaskRow[]).map(fromRow), done };
}

/** Plays unsent changes on top of a downloaded snapshot. */
export function applyOps(state: State, ops: Op[]): State {
  let s = state;
  for (const op of ops) {
    if (op.type === 'upsert') {
      const exists = s.tasks.some((t) => t.id === op.task.id);
      s = {
        ...s,
        tasks: exists
          ? s.tasks.map((t) => (t.id === op.task.id ? op.task : t))
          : [...s.tasks, op.task],
      };
    } else if (op.type === 'delete') {
      s = {
        tasks: s.tasks.filter((t) => t.id !== op.id),
        done: Object.fromEntries(
          Object.entries(s.done).map(([k, ids]) => [k, ids.filter((x) => x !== op.id)]),
        ),
      };
    } else {
      s = setDone(s, op.taskId, op.day, op.value);
    }
  }
  return s;
}

/**
 * Full sync: send, download, re-apply anything unsent.
 * Returns the merged state, or null if the server couldn't be reached.
 */
export async function syncState(): Promise<State | null> {
  await flush();
  const server = await pull();
  if (!server) return null;
  return applyOps(server, await pendingOps());
}

// ——— First sign-in on a device ———

/** Queues tasks made on this device before signing in, once per account. */
export async function uploadLocalOnce(userId: string, local: State): Promise<void> {
  if (await AsyncStorage.getItem(uploadedKey(userId))) return;
  const ops: Op[] = local.tasks.map((task) => ({ type: 'upsert', task }));
  for (const [day, ids] of Object.entries(local.done)) {
    for (const taskId of ids) ops.push({ type: 'done', taskId, day, value: true });
  }
  if (ops.length) await enqueue(...ops);
  await AsyncStorage.setItem(uploadedKey(userId), '1');
}

/** Listens for changes made on other devices. Returns an unsubscribe function. */
export function subscribe(userId: string, onChange: () => void): () => void {
  if (!supabase) return () => undefined;
  const client = supabase;
  const channel = client
    .channel(`kairos-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'tasks', filter: `user_id=eq.${userId}` },
      onChange,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'completions', filter: `user_id=eq.${userId}` },
      onChange,
    )
    .subscribe();
  return () => {
    client.removeChannel(channel);
  };
}
