/**
 * Handles Done / Snooze taps while the app is in the background or closed (Android).
 * Must be imported from the app entry (index.ts) so it is defined before anything else.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { handleResponse } from './reminders';

const TASK_NAME = 'kairos-notification-action';

if (Platform.OS !== 'web') {
  try {
    TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK_NAME, async ({ data }) => {
      if (data && 'actionIdentifier' in data) {
        await handleResponse(data as unknown as Notifications.NotificationResponse);
      }
    });
    Notifications.registerTaskAsync(TASK_NAME).catch(() => undefined);
  } catch {
    // Background tasks are unavailable in some environments (e.g. Expo Go);
    // the in-app listener still handles actions when the app is open.
  }
}
