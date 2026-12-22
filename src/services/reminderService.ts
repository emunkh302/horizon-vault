import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import {
  ACTION_MARK_DONE,
  ACTION_SNOOZE_1H,
  ACTION_SNOOZE_TOMORROW,
  CATEGORY_DATE_ACTIONS,
  CATEGORY_TASK_ACTIONS,
  CHANNEL_CRITICAL,
  CRITICAL_SOUND,
  buildNotificationPlan,
} from '../core/reminders';
import type { Settings, Task } from '../types/models';
import { IS_WEB } from '../platform';

export type NotificationPermissionState = 'granted' | 'denied' | 'undetermined' | 'unavailable';

if (!IS_WEB) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

function mapPermission(status: Notifications.NotificationPermissionsStatus): NotificationPermissionState {
  if (status.granted) return 'granted';
  const iosStatus = status.ios?.status;
  if (
    iosStatus === Notifications.IosAuthorizationStatus.PROVISIONAL ||
    iosStatus === Notifications.IosAuthorizationStatus.EPHEMERAL
  ) {
    return 'granted';
  }
  if (status.canAskAgain) return 'undetermined';
  return 'denied';
}

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  if (IS_WEB) return 'unavailable';
  try {
    return mapPermission(await Notifications.getPermissionsAsync());
  } catch {
    return 'unavailable';
  }
}

export async function requestNotificationPermissions(): Promise<NotificationPermissionState> {
  if (IS_WEB) return 'unavailable';
  try {
    const current = await Notifications.getPermissionsAsync();
    if (mapPermission(current) === 'granted') return 'granted';
    const result = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: false, allowSound: true },
    });
    return mapPermission(result);
  } catch {
    return 'unavailable';
  }
}

/** Android exact alarms are optional on newer versions; null means not Android. */
export async function getExactAlarmStatus(): Promise<boolean | null> {
  if (IS_WEB || Platform.OS !== 'android') return null;
  try {
    const result = await Notifications.getExactAlarmPermissionsAsync();
    return result.granted;
  } catch {
    return false;
  }
}

export async function requestExactAlarmPermission(): Promise<boolean | null> {
  if (IS_WEB || Platform.OS !== 'android') return null;
  try {
    const result = await Notifications.requestExactAlarmPermissionsAsync();
    return result.granted;
  } catch {
    return false;
  }
}

let setupPromise: Promise<void> | null = null;

/** Create Android channels and interactive notification categories once per session. */
export async function ensureNotificationSetup(): Promise<void> {
  if (IS_WEB) return;
  if (!setupPromise) {
    setupPromise = (async () => {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL_CRITICAL, {
          name: 'Critical overdue alarms',
          description: 'Siren alerts for overdue and time-critical reminders until marked done.',
          importance: Notifications.AndroidImportance.MAX,
          sound: CRITICAL_SOUND,
          enableVibrate: true,
          vibrationPattern: [0, 500, 300, 500, 300, 800, 300, 800],
          lightColor: '#EF4444',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
          showBadge: false,
        });
        await Notifications.setNotificationChannelAsync('horizon-high', {
          name: 'High-priority reminders',
          description: 'Repeating alerts for urgent tasks until they are done or snoozed.',
          importance: Notifications.AndroidImportance.MAX,
          sound: 'default',
          enableVibrate: true,
          vibrationPattern: [0, 250, 200, 250],
          lightColor: '#2DD4BF',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
          showBadge: false,
        });
        await Notifications.setNotificationChannelAsync('horizon-reminders', {
          name: 'Reminders',
          description: 'Single reminders for tasks and upcoming dates.',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          enableVibrate: true,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
          showBadge: false,
        });
      }

      const actions: Notifications.NotificationAction[] = [
        {
          identifier: ACTION_SNOOZE_1H,
          buttonTitle: 'Snooze 1h',
          options: { opensAppToForeground: true },
        },
        {
          identifier: ACTION_SNOOZE_TOMORROW,
          buttonTitle: 'Snooze tomorrow',
          options: { opensAppToForeground: true },
        },
        {
          identifier: ACTION_MARK_DONE,
          buttonTitle: 'Mark done',
          options: { opensAppToForeground: true },
        },
      ];

      // Identifiers must not contain ":" or "-".
      await Notifications.setNotificationCategoryAsync(CATEGORY_TASK_ACTIONS, actions, {
        previewPlaceholder: 'Reminder',
      });
      await Notifications.setNotificationCategoryAsync(CATEGORY_DATE_ACTIONS, actions, {
        previewPlaceholder: 'Reminder',
      });
    })().catch((error) => {
      setupPromise = null;
      throw error;
    });
  }
  await setupPromise;
}

/**
 * Rebuild every scheduled local notification from the current state.
 * The plan is deterministic, so cancelling all app notifications and
 * scheduling the new plan removes stale nags after completion or snooze.
 *
 * Notification actions open the app. The encrypted database cannot be
 * updated while the app is locked, so the queued action is applied right
 * after the next successful unlock.
 */
export async function reconcileNotifications(tasks: Task[], settings: Settings): Promise<number> {
  if (IS_WEB) return 0;

  if (!settings.notificationsEnabled) {
    await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
    return 0;
  }

  const permission = await getNotificationPermissionState();
  if (permission !== 'granted') {
    await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
    return 0;
  }

  await ensureNotificationSetup();

  const plan = buildNotificationPlan(tasks, settings, new Date(), {
    // iOS keeps at most 64 pending local notifications.
    maxNotifications: Platform.OS === 'ios' ? 64 : 160,
  });

  await Notifications.cancelAllScheduledNotificationsAsync();
  let scheduled = 0;

  for (const item of plan) {
    if (item.triggerAt <= Date.now()) continue;
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: item.identifier,
        content: {
          title: item.title,
          body: item.body,
          // Only an opaque id and non-sensitive routing data go in payload.
          data: { horizon: true, taskId: item.taskId, kind: item.kind },
          sound: item.sound,
          categoryIdentifier: item.categoryIdentifier,
          color: '#14B8A6',
          autoDismiss: true,
          priority: item.androidPriority === 'high' ? 'max' : 'default',
          threadIdentifier: `horizon-${item.taskId}`,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(item.triggerAt),
          channelId: item.channelId,
        },
      });
      scheduled += 1;
    } catch {
      // A single rejected trigger must not stop the rest of the plan.
    }
  }

  return scheduled;
}

let syncChain: Promise<void> = Promise.resolve();

/** Serialize rebuilds so an older plan cannot overwrite a newer one. */
export function queueReminderSync(tasks: Task[], settings: Settings): Promise<void> {
  if (IS_WEB) return Promise.resolve();
  const taskSnapshot = tasks.map((task) => ({ ...task }));
  const settingsSnapshot = { ...settings };
  syncChain = syncChain
    .catch(() => undefined)
    .then(async () => {
      await reconcileNotifications(taskSnapshot, settingsSnapshot);
    })
    .catch(() => undefined);
  return syncChain;
}
