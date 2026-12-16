/**
 * Local reminders. Everything is scheduled on the device itself, so reminders
 * fire with the app closed and no internet. Web has no scheduling, so every
 * function here is a no-op there.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { addDays, dateKey, formatRange, fromKey } from './dates';
import { supabaseConfigured } from './supabase';
import { enqueue } from './sync';
import { loadState, repeatDays, saveState, setDone, type Task } from './tasks';

export const remindersSupported = Platform.OS !== 'web';

export const CHANNEL_ID = 'reminders';
const CATEGORY_ID = 'task';
export const ACTION_DONE = 'done';
export const ACTION_SNOOZE = 'snooze';
const SNOOZE_MINUTES = 10;

let configured = false;

/** Notification handler, Android channel and Done/Snooze buttons. Safe to call repeatedly. */
export async function configureReminders(): Promise<void> {
  if (!remindersSupported || configured) return;
  configured = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Reminders',
      // Re-exported via `export *`, which the import plugin can't follow; TypeScript checks it.
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 180],
      lightColor: '#7D9A84',
    });
  }

  await Notifications.setNotificationCategoryAsync(CATEGORY_ID, [
    { identifier: ACTION_DONE, buttonTitle: 'Done', options: { opensAppToForeground: false } },
    {
      identifier: ACTION_SNOOZE,
      buttonTitle: `Snooze ${SNOOZE_MINUTES} min`,
      options: { opensAppToForeground: false },
    },
  ]);
}

/** Ask for permission to notify (and, on Android 12+, to fire at the exact minute). */
export async function ensurePermission(): Promise<boolean> {
  if (!remindersSupported) return false;
  await configureReminders();

  let { granted } = await Notifications.getPermissionsAsync();
  if (!granted) ({ granted } = await Notifications.requestPermissionsAsync());

  if (granted && Platform.OS === 'android') {
    try {
      const exact = await Notifications.getExactAlarmPermissionsAsync();
      if (!exact.granted) await Notifications.requestExactAlarmPermissionsAsync();
    } catch {
      // Not declared in this build (e.g. Expo Go): reminders still fire, just approximately.
    }
  }
  return granted;
}

function content(task: Task): Notifications.NotificationContentInput {
  const when = task.time === null ? '' : formatRange(task.time, task.endTime);
  return {
    title: task.title,
    body: task.reminder ? `In ${task.reminder} min · ${when}` : when,
    data: { taskId: task.id },
    categoryIdentifier: CATEGORY_ID,
    sound: true,
  };
}

/** Builds the triggers for a task's reminder. */
function triggers(task: Task): Notifications.NotificationTriggerInput[] {
  if (task.time === null || task.reminder === null) return [];

  const fireAt = task.time - task.reminder;
  // A reminder before midnight belongs to the previous day.
  const dayShift = Math.floor(fireAt / 1440);
  const minuteOfDay = ((fireAt % 1440) + 1440) % 1440;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  const channelId = CHANNEL_ID;

  if (task.repeat === 'once') {
    const date = addDays(fromKey(task.date), dayShift);
    date.setHours(hour, minute, 0, 0);
    if (date.getTime() <= Date.now()) return [];
    return [{ type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId }];
  }

  if (task.repeat === 'daily') {
    return [{ type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId }];
  }

  return (repeatDays(task) ?? []).map((day) => ({
    type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
    // Expo counts weekdays 1–7 from Sunday.
    weekday: ((((day + dayShift) % 7) + 7) % 7) + 1,
    hour,
    minute,
    channelId,
  }));
}

export async function cancelReminders(ids: string[]): Promise<void> {
  if (!remindersSupported) return;
  await Promise.all(
    ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined)),
  );
}

/** Cancels a task's old reminders and schedules fresh ones. Returns the new ids. */
export async function scheduleReminders(task: Task): Promise<string[]> {
  if (!remindersSupported) return [];
  await cancelReminders(task.notificationIds);
  const list = triggers(task);
  if (list.length === 0) return [];
  if (!(await ensurePermission())) return [];
  const body = content(task);
  return Promise.all(
    list.map((trigger) => Notifications.scheduleNotificationAsync({ content: body, trigger })),
  );
}

// ——— Done / Snooze from the notification ———

type Listener = () => void;
const listeners = new Set<Listener>();

/** Lets the app reload its state after a notification action changed storage. */
export function onExternalChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const handled = new Set<string>();

/** Applies a Done or Snooze tap. Works on storage directly, so it can run in the background. */
export async function handleResponse(response: Notifications.NotificationResponse): Promise<void> {
  const request = response.notification.request;
  const key = `${request.identifier}:${response.actionIdentifier}:${response.notification.date}`;
  if (handled.has(key)) return;
  handled.add(key);

  const taskId = (request.content.data as { taskId?: string } | undefined)?.taskId;
  if (!taskId) return;

  if (response.actionIdentifier === ACTION_DONE) {
    const state = await loadState();
    const day = dateKey();
    await saveState(setDone(state, taskId, day, true));
    // Queue it for the server; it's sent next time the app syncs.
    if (supabaseConfigured) await enqueue({ type: 'done', taskId, day, value: true });
    listeners.forEach((l) => l());
  } else if (response.actionIdentifier === ACTION_SNOOZE) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: request.content.title ?? 'Reminder',
        body: `Snoozed · ${request.content.body ?? ''}`.trim(),
        data: request.content.data,
        categoryIdentifier: CATEGORY_ID,
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: SNOOZE_MINUTES * 60,
        channelId: CHANNEL_ID,
      },
    });
  }

  if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
    await Notifications.dismissNotificationAsync(request.identifier).catch(() => undefined);
  }
}
