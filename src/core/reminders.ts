import type { Settings, Task } from '../types/models';
import { MS_HOUR, MS_MINUTE, parseDate } from './dates';
import {
  getNextActionDue,
  getTaskSteps,
  normalizeTask,
} from './taskSchedule';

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
/** Overdue and time-critical alerts. The Android channel and iOS payload use the siren sound. */
export const CHANNEL_CRITICAL = 'horizon-critical';
export const CRITICAL_SOUND = 'siren.wav';

export const MASKED_BODY = 'Unlock Horizon to view details.';

export type PlannedKind = 'nag' | 'reminder' | 'advance';
export type PlannedSound = 'default' | typeof CRITICAL_SOUND;
export type PlannedChannel =
  | typeof CHANNEL_HIGH
  | typeof CHANNEL_STANDARD
  | typeof CHANNEL_CRITICAL;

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
  channelId: PlannedChannel;
  categoryIdentifier: typeof CATEGORY_TASK_ACTIONS | typeof CATEGORY_DATE_ACTIONS;
  androidPriority: 'high' | 'normal';
  sound: PlannedSound;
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
export const DEFAULT_NAG_CAP = 96;
export const DEFAULT_OVERDUE_DELAY_MS = MS_MINUTE;

/**
 * Early anchors relative to the due time, in minutes. Anchors larger than the
 * task's early-reminder setting are skipped, so a 3-day lead gets daily
 * reminders first, then alerts get closer together near the due time.
 */
const PRE_DUE_OFFSETS_MINUTES = [2880, 1440, 720, 360, 120, 60, 30, 15];

/**
 * Overdue cadence. Alerts start fast, then slow down so the pending
 * notification budget still covers the full 7-day window.
 */
const OVERDUE_STAGES: { intervalMinutes: number; count: number }[] = [
  { intervalMinutes: 15, count: 3 },
  { intervalMinutes: 30, count: 3 },
  { intervalMinutes: 60, count: 3 },
  { intervalMinutes: 120, count: 3 },
  { intervalMinutes: 240, count: 3 },
  { intervalMinutes: 480, count: 3 },
  { intervalMinutes: 720, count: 3 },
];

interface PersistentSeed {
  task: Task;
  firstAt: number;
  isDateEvent: boolean;
  isStep: boolean;
}

interface PlannedBase {
  base: PlannedNotification[];
  seed: PersistentSeed | null;
}

function planTask(
  task: Task,
  nowMs: number,
  snoozedUntil: number | null,
  overdueDelayMs: number,
): PlannedBase {
  const base: PlannedNotification[] = [];
  const taskId = task.id;
  const dueInfo = getNextActionDue(task);
  const due = dueInfo.due;
  if (!due) return { base, seed: null };

  const dueMs = due.getTime();
  const isDateEvent = task.category === 'birthdays';
  const isStepTask = getTaskSteps(task).length > 0;
  const persistent = task.keepAlerting || isStepTask;
  // Steps and date events use their own schedules instead of a general lead.
  const leadMinutes = isStepTask || isDateEvent ? 0 : task.remindBeforeMinutes;
  const isSnoozed = snoozedUntil !== null;

  const push = (
    identifier: string,
    triggerAt: number,
    kind: PlannedKind,
    title: string,
    channelId: PlannedChannel,
    categoryIdentifier: PlannedNotification['categoryIdentifier'],
    androidPriority: PlannedNotification['androidPriority'],
    sound: PlannedSound = 'default',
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
      sound,
    });
  };

  // Birthdays and anniversaries always get 7-day and 1-day advance reminders.
  if (isDateEvent && dueMs > nowMs && !isSnoozed) {
    const advanceTimes: [string, number][] = [
      ['adv_7d', dueMs - 7 * 86_400_000],
      ['adv_1d', dueMs - 1 * 86_400_000],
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

  if (!persistent) {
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
    } else if (dueMs > nowMs) {
      if (!isDateEvent && leadMinutes > 0) {
        const at = dueMs - leadMinutes * MS_MINUTE;
        if (at > nowMs) {
          push(
            `hz_${taskId}_adv_lead`,
            at,
            'advance',
            'Upcoming reminder',
            CHANNEL_STANDARD,
            CATEGORY_TASK_ACTIONS,
            'normal',
          );
        }
      }
      if (isDateEvent) {
        push(
          `hz_${taskId}_dayof`,
          dueMs,
          'reminder',
          'Reminder due',
          CHANNEL_STANDARD,
          CATEGORY_DATE_ACTIONS,
          'normal',
        );
      } else {
        push(
          `hz_${taskId}_due`,
          dueMs,
          'reminder',
          'Reminder due',
          CHANNEL_STANDARD,
          CATEGORY_TASK_ACTIONS,
          'normal',
        );
      }
    }
    return { base, seed: null };
  }

  // Persistent tasks with a future due time get early reminders at the
  // selected lead time, then closer to the due time. Steps and snoozed tasks
  // skip this block.
  if (!isDateEvent && !isStepTask && !isSnoozed && dueMs > nowMs && leadMinutes > 0) {
    const offsets = new Set<number>([leadMinutes]);
    for (const offset of PRE_DUE_OFFSETS_MINUTES) {
      if (offset <= leadMinutes) offsets.add(offset);
    }
    const ordered = [...offsets].sort((a, b) => b - a);
    for (const offset of ordered) {
      const at = dueMs - offset * MS_MINUTE;
      if (at <= nowMs) continue;
      push(
        `hz_${taskId}_adv_${offset}`,
        at,
        'advance',
        'Upcoming reminder',
        CHANNEL_HIGH,
        CATEGORY_TASK_ACTIONS,
        'high',
      );
    }
  }

  let firstAt: number;
  if (isSnoozed && snoozedUntil !== null) {
    firstAt = snoozedUntil;
  } else if (dueMs > nowMs) {
    firstAt = dueMs;
  } else {
    // Already due or overdue when reminders are rebuilt. Alert shortly from now.
    firstAt = nowMs + overdueDelayMs;
  }

  return {
    base,
    seed: { task, firstAt, isDateEvent, isStep: isStepTask },
  };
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
  const overdueDelayMs = Math.max(0, options.overdueDelayMs ?? DEFAULT_OVERDUE_DELAY_MS);
  const plateauIntervalMs = Math.max(15, Math.round(settings.nagIntervalMinutes)) * MS_MINUTE;

  const base: PlannedNotification[] = [];
  const seeds: PersistentSeed[] = [];

  const active = tasks
    .map((task) => normalizeTask(task))
    .filter((task) => {
      if (task.completedAt) return false;
      const dueInfo = getNextActionDue(task);
      if (!dueInfo.due) return false;
      // A routine with every step done is ready to complete and needs no alert.
      if (dueInfo.isStep && dueInfo.stepIndex === null) return false;
      return true;
    })
    .sort((a, b) => {
      const aDue = getNextActionDue(a).due!.getTime();
      const bDue = getNextActionDue(b).due!.getTime();
      return aDue - bDue || a.id.localeCompare(b.id);
    });

  for (const task of active) {
    const snoozedAt = parseDate(task.snoozedUntil);
    const snoozedUntil = snoozedAt && snoozedAt.getTime() > nowMs ? snoozedAt.getTime() : null;
    const planned = planTask(task, nowMs, snoozedUntil, overdueDelayMs);
    base.push(...planned.base);
    if (planned.seed) seeds.push(planned.seed);
  }

  const nagBudget = Math.max(0, maxNotifications - base.length);
  const fairShare = seeds.length > 0 && nagBudget > 0 ? Math.floor(nagBudget / seeds.length) : 0;
  const limit = Math.min(perTaskCap, fairShare);

  const nags: PlannedNotification[] = [];
  if (limit > 0) {
    for (const seed of seeds) {
      const windowEnd = seed.firstAt + nagWindowMs;
      let at = seed.firstAt;
      let slot = 0;
      let stageIndex = 0;
      let stageUsed = 0;

      while (at <= windowEnd && slot < limit) {
        const title =
          slot === 0
            ? seed.isStep
              ? 'Routine step due'
              : seed.isDateEvent
                ? 'Reminder due'
                : 'Reminder due now'
            : seed.isStep
              ? 'Routine step overdue'
              : 'Overdue reminder';

        nags.push({
          identifier: `hz_${seed.task.id}_nag_${slot}`,
          taskId: seed.task.id,
          triggerAt: at,
          kind: 'nag',
          title,
          body: MASKED_BODY,
          channelId: seed.isDateEvent ? CHANNEL_HIGH : CHANNEL_CRITICAL,
          categoryIdentifier: seed.isDateEvent
            ? CATEGORY_DATE_ACTIONS
            : CATEGORY_TASK_ACTIONS,
          androidPriority: 'high',
          sound: seed.isDateEvent ? 'default' : CRITICAL_SOUND,
        });
        slot += 1;

        // Pick the wait before the next alert. Early overdue alerts come fast;
        // later ones slow down, then use the user's nag interval.
        let intervalMs: number;
        if (stageIndex < OVERDUE_STAGES.length) {
          const stage = OVERDUE_STAGES[stageIndex]!;
          intervalMs = stage.intervalMinutes * MS_MINUTE;
          stageUsed += 1;
          if (stageUsed >= stage.count) {
            stageIndex += 1;
            stageUsed = 0;
          }
        } else {
          intervalMs = plateauIntervalMs;
        }
        at += intervalMs;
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
