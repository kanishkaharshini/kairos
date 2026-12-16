import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';

import {
  EMPTY_STATE,
  loadState,
  newId,
  saveState,
  setDone,
  type State,
  type Task,
  type TaskDraft,
} from '@/lib/tasks';
import {
  cancelReminders,
  configureReminders,
  handleResponse,
  onExternalChange,
  remindersSupported,
  scheduleReminders,
} from '@/lib/reminders';
import {
  applyOps,
  clearOutbox,
  enqueue,
  flush,
  pendingOps,
  subscribe,
  syncState,
  uploadLocalOnce,
  type Op,
} from '@/lib/sync';
import { useAuth } from './AuthProvider';

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline';

type TasksContext = {
  state: State;
  ready: boolean;
  addTask: (draft: TaskDraft) => Promise<void>;
  updateTask: (id: string, draft: TaskDraft) => Promise<void>;
  /** Removes a task; returns what's needed to undo it. */
  removeTask: (id: string) => Promise<Removed | null>;
  restoreTask: (removed: Removed) => Promise<void>;
  toggleDone: (id: string, key: string) => void;
  syncStatus: SyncStatus;
  lastSynced: Date | null;
  syncNow: () => Promise<void>;
  /**
   * Signs out and clears this device's copy (it stays safe on the server).
   * Returns false, staying signed in, if unsent changes couldn't be uploaded.
   */
  signOut: () => Promise<boolean>;
};

export type Removed = { task: Task; doneOn: string[] };

const Ctx = createContext<TasksContext | null>(null);

/** The fields that decide when a reminder rings. */
const reminderShape = (t: Task) =>
  JSON.stringify([t.title, t.time, t.endTime, t.reminder, t.repeat, t.days, t.date]);

/**
 * Reminder ids are per device. After a sync, keep this device's reminders for unchanged
 * tasks, (re)schedule new or changed ones, and cancel ones for tasks that are gone.
 */
async function reconcileReminders(prev: State, next: State): Promise<State> {
  const before = new Map(prev.tasks.map((t) => [t.id, t]));
  const tasks = await Promise.all(
    next.tasks.map(async (t) => {
      const old = before.get(t.id);
      before.delete(t.id);
      if (old && reminderShape(old) === reminderShape(t)) {
        return { ...t, notificationIds: old.notificationIds };
      }
      return { ...t, notificationIds: await scheduleReminders({ ...t, notificationIds: old?.notificationIds ?? [] }) };
    }),
  );
  await Promise.all([...before.values()].map((t) => cancelReminders(t.notificationIds)));
  return { ...next, tasks };
}

export function TasksProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const userId = auth.enabled ? auth.userId : null;

  const [state, setState] = useState<State>(EMPTY_STATE);
  const [ready, setReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('off');
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  // Every state change goes through `apply`/`commit`, which keep this ref current.
  const stateRef = useRef(state);
  const userRef = useRef(userId);
  useEffect(() => {
    userRef.current = userId;
  }, [userId]);

  const apply = useCallback((loaded: State) => {
    stateRef.current = loaded;
    setState(loaded);
    setReady(true);
  }, []);

  const reload = useCallback(() => loadState().then(apply), [apply]);

  /** Applies a change locally and persists it on the device. */
  const commit = useCallback((next: State) => {
    stateRef.current = next;
    setState(next);
    void saveState(next);
  }, []);

  // ——— Sync ———

  const syncing = useRef<Promise<void> | null>(null);

  const syncNow = useCallback(async () => {
    if (!userRef.current) return;
    if (syncing.current) return syncing.current;
    syncing.current = (async () => {
      setSyncStatus('syncing');
      const merged = await syncState();
      if (!merged || !userRef.current) {
        setSyncStatus(userRef.current ? 'offline' : 'off');
        return;
      }
      // Changes made while downloading are still in the outbox: lay them on top.
      const latest = applyOps(merged, await pendingOps());
      commit(await reconcileReminders(stateRef.current, latest));
      setSyncStatus('synced');
      setLastSynced(new Date());
    })().finally(() => {
      syncing.current = null;
    });
    return syncing.current;
  }, [commit]);

  /** Queues a change for the server and sends it when possible. */
  const push = useCallback((...ops: Op[]) => {
    if (!userRef.current) return;
    void enqueue(...ops)
      .then(flush)
      .then((ok) => setSyncStatus(ok ? 'synced' : 'offline'));
  }, []);

  // Load this device's copy; reload when the app comes back to the front
  // (a notification action may have changed it), then sync.
  useEffect(() => {
    void loadState().then(apply);
    void configureReminders();
    const offExternal = onExternalChange(() => void reload().then(syncNow));
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') void reload().then(syncNow);
    });
    return () => {
      offExternal();
      appState.remove();
    };
  }, [apply, reload, syncNow]);

  // On sign-in: upload anything made on this device before, sync, and listen for changes
  // from other devices.
  useEffect(() => {
    if (!userId || !ready) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void uploadLocalOnce(userId, stateRef.current).then(syncNow);
    const unsubscribe = subscribe(userId, () => {
      clearTimeout(timer);
      timer = setTimeout(() => void syncNow(), 400);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [userId, ready, syncNow]);

  // Done / Snooze tapped while the app is open, or the tap that opened it.
  useEffect(() => {
    if (!remindersSupported) return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => void handleResponse(r));
    Notifications.getLastNotificationResponseAsync()
      .then((r) => r && handleResponse(r))
      .then(() => Notifications.clearLastNotificationResponseAsync())
      .catch(() => undefined);
    return () => sub.remove();
  }, []);

  // ——— Changes ———

  const addTask = useCallback(
    async (draft: TaskDraft) => {
      const task: Task = { ...draft, id: newId(), notificationIds: [], createdAt: Date.now() };
      task.notificationIds = await scheduleReminders(task);
      const s = stateRef.current;
      commit({ ...s, tasks: [...s.tasks, task] });
      push({ type: 'upsert', task });
    },
    [commit, push],
  );

  const updateTask = useCallback(
    async (id: string, draft: TaskDraft) => {
      const existing = stateRef.current.tasks.find((t) => t.id === id);
      if (!existing) return;
      const task: Task = { ...existing, ...draft };
      task.notificationIds = await scheduleReminders(task);
      const s = stateRef.current;
      commit({ ...s, tasks: s.tasks.map((t) => (t.id === id ? task : t)) });
      push({ type: 'upsert', task });
    },
    [commit, push],
  );

  const removeTask = useCallback(
    async (id: string): Promise<Removed | null> => {
      const s = stateRef.current;
      const task = s.tasks.find((t) => t.id === id);
      if (!task) return null;
      await cancelReminders(task.notificationIds);
      const doneOn = Object.keys(s.done).filter((k) => s.done[k].includes(id));
      const done = Object.fromEntries(
        Object.entries(s.done).map(([k, ids]) => [k, ids.filter((x) => x !== id)]),
      );
      commit({ tasks: s.tasks.filter((t) => t.id !== id), done });
      push({ type: 'delete', id });
      return { task, doneOn };
    },
    [commit, push],
  );

  const restoreTask = useCallback(
    async ({ task, doneOn }: Removed) => {
      const restored: Task = {
        ...task,
        notificationIds: await scheduleReminders({ ...task, notificationIds: [] }),
      };
      let s = stateRef.current;
      s = { ...s, tasks: [...s.tasks.filter((t) => t.id !== task.id), restored] };
      for (const key of doneOn) s = setDone(s, task.id, key, true);
      commit(s);
      push(
        { type: 'upsert', task: restored },
        ...doneOn.map((day): Op => ({ type: 'done', taskId: task.id, day, value: true })),
      );
    },
    [commit, push],
  );

  const toggleDone = useCallback(
    (id: string, key: string) => {
      const s = stateRef.current;
      const value = !(s.done[key]?.includes(id) ?? false);
      commit(setDone(s, id, key, value));
      push({ type: 'done', taskId: id, day: key, value });
    },
    [commit, push],
  );

  const signOut = useCallback(async () => {
    const s = stateRef.current;
    // Send anything unsent first, so nothing is lost. If that fails, stay signed in.
    if (!(await flush())) return false;
    await Promise.all(s.tasks.map((t) => cancelReminders(t.notificationIds)));
    await clearOutbox();
    commit(EMPTY_STATE);
    await auth.signOut();
    return true;
  }, [auth, commit]);

  const value = useMemo(
    () => ({
      state,
      ready,
      addTask,
      updateTask,
      removeTask,
      restoreTask,
      toggleDone,
      syncStatus: userId ? syncStatus : ('off' as const),
      lastSynced,
      syncNow,
      signOut,
    }),
    [
      state,
      ready,
      addTask,
      updateTask,
      removeTask,
      restoreTask,
      toggleDone,
      userId,
      syncStatus,
      lastSynced,
      syncNow,
      signOut,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTasks(): TasksContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTasks must be used inside <TasksProvider>');
  return ctx;
}
