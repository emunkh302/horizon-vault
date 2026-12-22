import type { Settings, Task } from '../types/models';
import { MS_HOUR, MS_MINUTE, parseDate } from './dates';

export const ACTION_MARK_DONE = 'MARK_DONE';
export const ACTION_SNOOZE_1H = 'SNOOZE_1H';
export const ACTION_SNOOZE_TOMORROW = 'SNOOZE_TOMORROW';

export type ReminderAction =
  | typeof ACTION_MARK_DONE
  | typeof ACTION_SNOOZE_1H
  | typeof ACTION_SNOOZE_TOMORROW;

export type SnoozeAction = typeof ACTION_SNOOZE_1H | typeof ACTION_SNOOZE_TOMORROW;

export const CATEGORY_TASK_ACTIONS = 'HORIZON_TASK_ACTIONS';
export const CATEGORY_DATE_ACTIONS = 'HORIZON_DATE_ACTIONS';

export const CHANNEL_HIGH = 'horizon-high';
export const CHANNEL_STANDARD = 'horizon-reminders';

export const MASKED_BODY = 'Unlock Horizon to view details.';

export type PlannedKind = 'nag' | 'reminder' | 'advance';

export interface PlannedNotification {
  identifier: string;
  taskId: string;
  /** Milliseconds since the Unix epoch. */
  triggerAt: number;
  kind: PlannedKind;
  /** Visible notification title. It never contains the task title or notes. */
  title: string;
  /** Visible notification body. Always privacy-masked. */
  body: string;
  channelId: typeof CHANNEL_HIGH | typeof CHANNEL_STANDARD;
  categoryIdentifier: typeof CATEGORY_TASK_ACTIONS | typeof CATEGORY_DATE_ACTIONS;
  androidPriority: 'high' | 'normal';
}

export interface ReminderPlanOptions {
  /** iOS allows at most 64 pending local notifications. */
  maxNotifications?: number;
  /** How far ahead repeating high-priority reminders are scheduled. */
  nagWindowMs?: number;
  /** Hard cap for one task so other tasks still get slots. */
  perTaskNagCap?: number;
  /** Delay before the first alert for an already-overdue task. */
  overdueDelayMs?: number;
}

export const DEFAULT_NAG_WINDOW_MS = 7 * 86_400_000;
export const DEFAULT_NAG_CAP = 48;
export const DEFAULT_OVERDUE_DELAY_MS = MS_MINUTE;

interface NagSeed {
  task: Task;
  firstAt: number;
}

function planAdvanceAndBase(
  task: Task,
  due: Date,
  nowMs: number,
  snoozedUntil: number | null,
): { base: PlannedNotification[]; nag: NagSeed | null } {
  const base: PlannedNotification[] = [];
  const taskId = task.id;
  const isDateEvent = task.category === 'birthdays';
  const isHigh = task.priority === 'high';
  const isFuture = due.getTime() > nowMs;
  const isSnoozed = snoozedUntil !== null && snoozedUntil > nowMs;

  const push = (
    identifier: string,
    triggerAt: number,
    kind: PlannedKind,
    title: string,
    channelId: PlannedNotification['channelId'],
    categoryIdentifier: PlannedNotification['categoryIdentifier'],
    androidPriority: PlannedNotification['androidPriority'],
  ) => {
    base.push({
      identifier,
      taskId,
      triggerAt,
      kind,
      title,
      body: MASKED_BODY,
      channelId,
      categoryIdentifier,
      androidPriority,
    });
  };

  // Advance birthday / anniversary reminders: 7 days before and 1 day before.
  // The day-of alert is the first nag for High priority, or a single reminder
  // for Medium and Low priority.
  if (isDateEvent && isFuture && !isSnoozed) {
    const advanceTimes: [string, number][] = [
      ['adv_7d', due.getTime() - 7 * 86_400_000],
      ['adv_1d', due.getTime() - 1 * 86_400_000],
    ];
    for (const [slot, at] of advanceTimes) {
      if (at > nowMs) {
        push(
          `hz_${taskId}_${slot}`,
          at,
          'advance',
          'Upcoming reminder',
          CHANNEL_STANDARD,
          CATEGORY_DATE_ACTIONS,
          'normal',
        );
      }
    }
  }

  if (isHigh) {
    let firstAt: number;
    if (isSnoozed && snoozedUntil !== null) {
      firstAt = snoozedUntil;
    } else if (due.getTime() > nowMs) {
      firstAt = due.getTime();
    } else {
      // Already overdue when reminders are rebuilt. Start shortly from now.
      firstAt = nowMs + DEFAULT_OVERDUE_DELAY_MS;
    }
    return { base, nag: { task, firstAt } };
  }

  // Medium and Low priority: one alert.
  if (isSnoozed && snoozedUntil !== null) {
    push(
      `hz_${taskId}_snooze`,
      snoozedUntil,
      'reminder',
      'Reminder due',
      CHANNEL_STANDARD,
      CATEGORY_TASK_ACTIONS,
      'normal',
    );
  } else if (isFuture) {
    if (isDateEvent) {
      push(
        `hz_${taskId}_dayof`,
        due.getTime(),
        'reminder',
        'Reminder due',
        CHANNEL_STANDARD,
        CATEGORY_DATE_ACTIONS,
        'normal',
      );
    } else {
      push(
        `hz_${taskId}_due`,
        due.getTime(),
        'reminder',
        'Reminder due',
        CHANNEL_STANDARD,
        CATEGORY_TASK_ACTIONS,
        'normal',
      );
    }
  }

  return { base, nag: null };
}

/**
 * Turn tasks and settings into a deterministic list of local notifications.
 * This function is pure, so every rule is unit-testable without a device.
 *
 * Privacy rule: visible text never includes the task title, notes, checklist
 * text, vault data, account names, or amounts.
 */
export function buildNotificationPlan(
  tasks: Task[],
  settings: Pick<Settings, 'notificationsEnabled' | 'nagIntervalMinutes'>,
  now: Date = new Date(),
  options: ReminderPlanOptions = {},
): PlannedNotification[] {
  if (!settings.notificationsEnabled) return [];

  const nowMs = now.getTime();
  const maxNotifications = Math.max(1, options.maxNotifications ?? 64);
  const nagWindowMs = options.nagWindowMs ?? DEFAULT_NAG_WINDOW_MS;
  const perTaskCap = Math.max(1, options.perTaskNagCap ?? DEFAULT_NAG_CAP);
  const intervalMs = Math.max(1, settings.nagIntervalMinutes) * MS_MINUTE;

  const base: PlannedNotification[] = [];
  const nagSeeds: NagSeed[] = [];

  const active = tasks
    .filter((task) => !task.completedAt && parseDate(task.dueAt) !== null)
    .sort((a, b) => {
      const aDue = parseDate(a.dueAt)!.getTime();
      const bDue = parseDate(b.dueAt)!.getTime();
      return aDue - bDue || a.id.localeCompare(b.id);
    });

  for (const task of active) {
    const due = parseDate(task.dueAt)!;
    const snoozedAt = parseDate(task.snoozedUntil);
    const snoozedUntil = snoozedAt && snoozedAt.getTime() > nowMs ? snoozedAt.getTime() : null;
    const planned = planAdvanceAndBase(task, due, nowMs, snoozedUntil);
    base.push(...planned.base);
    if (planned.nag) nagSeeds.push(planned.nag);
  }

  let nagBudget = maxNotifications - base.length;
  let fairShare = 0;
  if (nagSeeds.length > 0 && nagBudget > 0) {
    fairShare = Math.max(1, Math.floor(nagBudget / nagSeeds.length));
  }
  const nagLimit = Math.min(perTaskCap, fairShare);

  const nags: PlannedNotification[] = [];
  if (nagLimit > 0) {
    for (const seed of nagSeeds) {
      const windowEnd = seed.firstAt + nagWindowMs;
      let slot = 0;
      for (
        let at = seed.firstAt;
        at <= windowEnd && slot < nagLimit;
        at += intervalMs, slot += 1
      ) {
        nags.push({
          identifier: `hz_${seed.task.id}_nag_${slot}`,
          taskId: seed.task.id,
          triggerAt: at,
          kind: 'nag',
          title: 'High-priority reminder due',
          body: MASKED_BODY,
          channelId: CHANNEL_HIGH,
          categoryIdentifier: CATEGORY_TASK_ACTIONS,
          androidPriority: 'high',
        });
      }
    }
  }

  return [...base, ...nags]
    .sort((a, b) => a.triggerAt - b.triggerAt || a.identifier.localeCompare(b.identifier))
    .slice(0, maxNotifications);
}

export function actionFromResponse(actionIdentifier: string): ReminderAction | null {
  if (
    actionIdentifier === ACTION_MARK_DONE ||
    actionIdentifier === ACTION_SNOOZE_1H ||
    actionIdentifier === ACTION_SNOOZE_TOMORROW
  ) {
    return actionIdentifier;
  }
  return null;
}

/** Read the opaque task id from notification data. */
export function taskIdFromNotificationData(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const taskId = (data as { taskId?: unknown }).taskId;
  return typeof taskId === 'string' && taskId.length > 0 ? taskId : null;
}

/** Compute the new reminder time for a snooze action. */
export function snoozeUntil(now: Date, action: SnoozeAction): Date {
  if (action === ACTION_SNOOZE_1H) {
    return new Date(now.getTime() + MS_HOUR);
  }
  // "Snooze tomorrow" means 9:00 AM local time on the next calendar day.
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0, 0);
}
