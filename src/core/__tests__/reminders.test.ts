import { describe, expect, test } from 'bun:test';

import {
  ACTION_MARK_DONE,
  ACTION_SNOOZE_1H,
  ACTION_SNOOZE_TOMORROW,
  CATEGORY_DATE_ACTIONS,
  CATEGORY_TASK_ACTIONS,
  CHANNEL_CRITICAL,
  CHANNEL_HIGH,
  CHANNEL_STANDARD,
  CRITICAL_SOUND,
  MASKED_BODY,
  actionFromResponse,
  buildNotificationPlan,
  snoozeUntil,
  taskIdFromNotificationData,
} from '../reminders';
import type { Category, Priority, Settings, Task, TaskStep } from '../../types/models';

function at(year: number, monthIndex: number, day: number, hour = 9, minute = 0): string {
  return new Date(year, monthIndex, day, hour, minute, 0, 0).toISOString();
}

function makeTask(overrides: Partial<Task> = {}): Task {
  const stamp = at(2026, 0, 1);
  return {
    id: 'task-1',
    title: 'Pay Chase Sapphire card ending 4242',
    notes: 'Minimum payment $245.17 — secret note',
    dueAt: at(2026, 5, 2, 9),
    priority: 'medium' as Priority,
    category: 'personal' as Category,
    recurrence: { type: 'none' },
    remindBeforeMinutes: 0,
    keepAlerting: overrides.priority === 'high',
    steps: [],
    vaultItemId: null,
    seriesId: null,
    createdAt: stamp,
    updatedAt: stamp,
    completedAt: null,
    snoozedUntil: null,
    ...overrides,
  };
}

const NOW = new Date(2026, 5, 1, 8, 0, 0, 0);

const SETTINGS: Pick<Settings, 'notificationsEnabled' | 'nagIntervalMinutes'> = {
  notificationsEnabled: true,
  nagIntervalMinutes: 120,
};

describe('notification plan privacy', () => {
  test('visible text never contains the task title, notes, or amounts', () => {
    const secretTitle = 'Pay Chase Sapphire card ending 4242';
    const secretNotes = 'Minimum payment $245.17 — secret note';
    const tasks = [
      makeTask({ id: 'high', title: secretTitle, notes: secretNotes, priority: 'high', dueAt: at(2026, 5, 2, 9) }),
      makeTask({
        id: 'birthday',
        title: "Mom's 70th birthday",
        notes: 'Book the blue restaurant',
        priority: 'medium',
        category: 'birthdays',
        dueAt: at(2026, 5, 15, 9),
      }),
      makeTask({ id: 'medium', title: secretTitle, notes: secretNotes, priority: 'medium' }),
    ];

    const plan = buildNotificationPlan(tasks, SETTINGS, NOW);
    expect(plan.length).toBeGreaterThan(3);

    for (const item of plan) {
      const visible = `${item.title}\n${item.body}`;
      for (const secret of [
        secretTitle,
        'Chase',
        'Sapphire',
        '4242',
        '245.17',
        'Minimum payment',
        "Mom's",
        '70th',
        'birthday',
        'restaurant',
      ]) {
        expect(visible.toLowerCase()).not.toContain(secret.toLowerCase());
      }
      expect(item.body).toBe(MASKED_BODY);
      expect(Object.keys(item)).not.toContain('notes');
    }
  });
});

describe('single reminders for Medium and Low priority', () => {
  test('schedules one alert at the due time with standard channel and actions', () => {
    const plan = buildNotificationPlan([makeTask({ id: 'm1', priority: 'medium' })], SETTINGS, NOW);
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({
      identifier: 'hz_m1_due',
      taskId: 'm1',
      kind: 'reminder',
      title: 'Reminder due',
      body: MASKED_BODY,
      channelId: CHANNEL_STANDARD,
      categoryIdentifier: CATEGORY_TASK_ACTIONS,
      androidPriority: 'normal',
      triggerAt: new Date(at(2026, 5, 2, 9)).getTime(),
    });
  });

  test('Low priority also gets a single reminder', () => {
    const plan = buildNotificationPlan(
      [makeTask({ id: 'l1', priority: 'low', dueAt: at(2026, 5, 3, 12) })],
      SETTINGS,
      NOW,
    );
    expect(plan).toHaveLength(1);
    expect(plan[0]!.identifier).toBe('hz_l1_due');
  });

  test('past one-time reminders are not scheduled again', () => {
    const plan = buildNotificationPlan(
      [makeTask({ id: 'past', priority: 'medium', dueAt: at(2026, 4, 1, 9) })],
      SETTINGS,
      NOW,
    );
    expect(plan).toEqual([]);
  });

  test('disabled notifications produce an empty plan', () => {
    const plan = buildNotificationPlan(
      [makeTask({ priority: 'high' })],
      { ...SETTINGS, notificationsEnabled: false },
      NOW,
    );
    expect(plan).toEqual([]);
  });
});

describe('repeating High-priority nagging', () => {
  test('starts at due time with the critical channel and escalates after due', () => {
    const due = new Date(at(2026, 5, 2, 9, 30));
    const task = makeTask({ id: 'h1', priority: 'high', dueAt: due.toISOString() });
    const plan = buildNotificationPlan([task], SETTINGS, NOW, { perTaskNagCap: 6 });
    const nags = plan.filter((item) => item.kind === 'nag');

    expect(nags).toHaveLength(6);
    expect(nags[0]!.triggerAt).toBe(due.getTime());
    expect(nags[0]).toMatchObject({
      taskId: 'h1',
      kind: 'nag',
      title: 'Reminder due now',
      body: MASKED_BODY,
      channelId: CHANNEL_CRITICAL,
      sound: CRITICAL_SOUND,
      categoryIdentifier: CATEGORY_TASK_ACTIONS,
      androidPriority: 'high',
    });
    const gaps = nags.slice(1).map((item, index) => item.triggerAt - nags[index]!.triggerAt);
    expect(gaps).toEqual([15, 15, 15, 30, 30].map((minutes) => minutes * 60_000));
    expect(nags[1]!.title).toBe('Overdue reminder');
    expect(new Set(plan.map((item) => item.identifier)).size).toBe(plan.length);
  });

  test('alerts slow down after the early overdue stages and use the configured interval', () => {
    const task = makeTask({ id: 'h2', priority: 'high', dueAt: at(2026, 5, 2, 9, 0) });
    const fast = buildNotificationPlan([task], { ...SETTINGS, nagIntervalMinutes: 30 }, NOW, {
      perTaskNagCap: 26,
    }).filter((item) => item.kind === 'nag');
    expect(fast).toHaveLength(26);
    expect(fast[23]!.triggerAt - fast[22]!.triggerAt).toBe(30 * 60_000);

    const slow = buildNotificationPlan([task], { ...SETTINGS, nagIntervalMinutes: 240 }, NOW, {
      perTaskNagCap: 26,
    }).filter((item) => item.kind === 'nag');
    expect(slow[23]!.triggerAt - slow[22]!.triggerAt).toBe(240 * 60_000);
  });

  test('an overdue High task starts alerting soon after reminders are rebuilt', () => {
    const overdue = makeTask({ id: 'h3', priority: 'high', dueAt: at(2026, 4, 20, 9) });
    const plan = buildNotificationPlan([overdue], SETTINGS, NOW, { perTaskNagCap: 3 });
    expect(plan).toHaveLength(3);
    expect(plan[0]!.triggerAt).toBe(NOW.getTime() + 60_000);
    expect(plan[0]!.channelId).toBe(CHANNEL_CRITICAL);
    expect(plan[0]!.sound).toBe(CRITICAL_SOUND);
    expect(plan[1]!.triggerAt - plan[0]!.triggerAt).toBe(15 * 60_000);
  });

  test('completed High tasks produce no reminders', () => {
    const done = makeTask({
      id: 'done',
      priority: 'high',
      completedAt: at(2026, 5, 1, 7),
    });
    expect(buildNotificationPlan([done], SETTINGS, NOW)).toEqual([]);
  });

  test('shares the pending-notification budget across High tasks', () => {
    const tasks = [1, 2, 3].map((index) =>
      makeTask({
        id: `multi-${index}`,
        priority: 'high',
        dueAt: at(2026, 5, 2 + index, 9),
      }),
    );
    const plan = buildNotificationPlan(tasks, SETTINGS, NOW, { maxNotifications: 10 });
    expect(plan).toHaveLength(9);
    const counts = new Map<string, number>();
    for (const item of plan) counts.set(item.taskId, (counts.get(item.taskId) ?? 0) + 1);
    expect(counts).toEqual(
      new Map([
        ['multi-1', 3],
        ['multi-2', 3],
        ['multi-3', 3],
      ]),
    );
  });

  test('hard caps and maxNotifications are respected', () => {
    const tasks = Array.from({ length: 5 }, (_, index) =>
      makeTask({ id: `cap-${index}`, priority: 'high', dueAt: at(2026, 5, 2, 9) }),
    );
    const plan = buildNotificationPlan(tasks, SETTINGS, NOW, {
      maxNotifications: 64,
      perTaskNagCap: 2,
    });
    expect(plan).toHaveLength(10);

    const solo = buildNotificationPlan(
      [makeTask({ id: 'solo', priority: 'high', dueAt: at(2026, 5, 2, 9) })],
      SETTINGS,
      NOW,
      { maxNotifications: 4, perTaskNagCap: 48 },
    );
    expect(solo).toHaveLength(4);
  });
});

describe('early and escalating alerts', () => {
  test('a bill with a 3-day lead starts early reminders, then a critical due alert', () => {
    const now = new Date(2026, 4, 27, 8, 0, 0, 0); // May 27, 8:00
    const task = makeTask({
      id: 'rent',
      title: 'Pay rent',
      priority: 'high',
      category: 'bills',
      dueAt: new Date(2026, 4, 31, 9).toISOString(),
      remindBeforeMinutes: 4320,
      keepAlerting: true,
    });
    const plan = buildNotificationPlan([task], SETTINGS, now, { perTaskNagCap: 20 });
    const advances = plan.filter((item) => item.kind === 'advance');
    expect(advances.length).toBe(9);
    expect(advances[0]!.identifier).toBe('hz_rent_adv_4320');
    expect(advances[0]!.triggerAt).toBe(new Date(2026, 4, 28, 9, 0).getTime());
    expect(
      advances.every(
        (item) =>
          item.channelId === CHANNEL_HIGH &&
          item.title === 'Upcoming reminder' &&
          item.body === MASKED_BODY,
      ),
    ).toBe(true);

    const nags = plan.filter((item) => item.kind === 'nag');
    expect(nags[0]).toMatchObject({
      triggerAt: new Date(2026, 4, 31, 9, 0).getTime(),
      title: 'Reminder due now',
      channelId: CHANNEL_CRITICAL,
      sound: CRITICAL_SOUND,
    });
    expect(nags[1]!.triggerAt - nags[0]!.triggerAt).toBe(15 * 60_000);
  });

  test('a 2-hour lead task alerts at 2h, 1h, 30m, 15m, and due time', () => {
    const pickup = makeTask({
      id: 'pickup',
      title: 'Pick up child from school early',
      priority: 'high',
      dueAt: at(2026, 5, 2, 14),
      remindBeforeMinutes: 120,
      keepAlerting: true,
    });
    const plan = buildNotificationPlan([pickup], SETTINGS, NOW, { perTaskNagCap: 10 });
    const due = new Date(at(2026, 5, 2, 14)).getTime();
    const advances = plan.filter((item) => item.kind === 'advance');
    expect(advances.map((item) => item.triggerAt)).toEqual(
      [120, 60, 30, 15].map((minutes) => due - minutes * 60_000),
    );
    const nags = plan.filter((item) => item.kind === 'nag');
    expect(nags[0]!.triggerAt).toBe(due);
    expect(nags[0]!.channelId).toBe(CHANNEL_CRITICAL);
  });

  test('a single-alert task gets one advance alert and one due alert', () => {
    const task = makeTask({
      id: 'm-lead',
      priority: 'medium',
      dueAt: at(2026, 5, 2, 9),
      remindBeforeMinutes: 120,
      keepAlerting: false,
    });
    const plan = buildNotificationPlan([task], SETTINGS, NOW);
    expect(plan.map((item) => ({ kind: item.kind, channel: item.channelId }))).toEqual([
      { kind: 'advance', channel: CHANNEL_STANDARD },
      { kind: 'reminder', channel: CHANNEL_STANDARD },
    ]);
  });
});

describe('timed routine steps', () => {
  const routineSteps: TaskStep[] = [
    { id: 'step-1', text: 'Take dose 1', waitMinutes: 15, completedAt: null },
    { id: 'step-2', text: 'Take dose 2', waitMinutes: 15, completedAt: null },
    { id: 'step-3', text: 'Take dose 3', waitMinutes: 0, completedAt: null },
  ];

  test('step alerts use the next step time and skip general early reminders', () => {
    const task = makeTask({
      id: 'pills',
      title: 'Take pills',
      priority: 'high',
      dueAt: at(2026, 5, 2, 8),
      remindBeforeMinutes: 120,
      keepAlerting: true,
      steps: routineSteps.map((step) => ({ ...step })),
    });
    const plan = buildNotificationPlan([task], SETTINGS, NOW, { perTaskNagCap: 4 });
    expect(plan.some((item) => item.kind === 'advance')).toBe(false);
    const nags = plan.filter((item) => item.kind === 'nag');
    expect(nags).toHaveLength(4);
    expect(nags[0]).toMatchObject({
      triggerAt: new Date(at(2026, 5, 2, 8)).getTime(),
      title: 'Routine step due',
      channelId: CHANNEL_CRITICAL,
      sound: CRITICAL_SOUND,
    });
    expect(nags[1]!.triggerAt - nags[0]!.triggerAt).toBe(15 * 60_000);
    expect(nags[1]!.title).toBe('Routine step overdue');
  });

  test('after step 1 is marked done, the next alert moves to step 2 after the wait', () => {
    const now = new Date(2026, 4, 2, 8, 5, 0, 0); // May 2, 8:05
    const steps = routineSteps.map((step) => ({ ...step }));
    steps[0]!.completedAt = new Date(2026, 4, 2, 8, 4, 0, 0).toISOString();
    const task = makeTask({
      id: 'pills-next',
      title: 'Take pills',
      priority: 'high',
      dueAt: at(2026, 4, 2, 8),
      keepAlerting: true,
      steps,
    });
    const plan = buildNotificationPlan([task], SETTINGS, now, { perTaskNagCap: 2 });
    expect(plan[0]!.triggerAt).toBe(new Date(2026, 4, 2, 8, 19, 0, 0).getTime());
    expect(plan[0]!.kind).toBe('nag');
  });
});

describe('birthdays and anniversaries', () => {
  test('Medium date events get 7-day, 1-day, and day-of advance reminders', () => {
    const birthday = makeTask({
      id: 'bday',
      title: "Mom's birthday",
      priority: 'medium',
      category: 'birthdays',
      dueAt: at(2026, 5, 20, 9),
    });
    const plan = buildNotificationPlan([birthday], SETTINGS, NOW);
    expect(plan.map((item) => item.identifier)).toEqual([
      'hz_bday_adv_7d',
      'hz_bday_adv_1d',
      'hz_bday_dayof',
    ]);
    expect(plan.map((item) => new Date(item.triggerAt).getDate())).toEqual([13, 19, 20]);
    expect(plan.every((item) => item.categoryIdentifier === CATEGORY_DATE_ACTIONS)).toBe(true);
    expect(plan.every((item) => item.body === MASKED_BODY)).toBe(true);
    expect(plan[0]!.title).toBe('Upcoming reminder');
    expect(plan[1]!.title).toBe('Upcoming reminder');
    expect(plan[2]!.title).toBe('Reminder due');
  });

  test('advance reminders already in the past are skipped', () => {
    const birthday = makeTask({
      id: 'bday-soon',
      priority: 'medium',
      category: 'birthdays',
      dueAt: at(2026, 5, 3, 9), // 2 days after NOW
    });
    const plan = buildNotificationPlan([birthday], SETTINGS, NOW);
    expect(plan.map((item) => item.identifier)).toEqual(['hz_bday-soon_adv_1d', 'hz_bday-soon_dayof']);
  });

  test('High date events combine advance reminders with nagging from the day itself', () => {
    const birthday = makeTask({
      id: 'bday-high',
      priority: 'high',
      category: 'birthdays',
      dueAt: at(2026, 5, 20, 9),
    });
    const plan = buildNotificationPlan([birthday], SETTINGS, NOW, { perTaskNagCap: 2 });
    expect(plan.map((item) => item.identifier)).toEqual([
      'hz_bday-high_adv_7d',
      'hz_bday-high_adv_1d',
      'hz_bday-high_nag_0',
      'hz_bday-high_nag_1',
    ]);
    expect(plan[0]!.kind).toBe('advance');
    expect(plan[2]!.kind).toBe('nag');
    expect(plan[2]!.channelId).toBe(CHANNEL_HIGH);
    expect(new Date(plan[2]!.triggerAt).getDate()).toBe(20);
  });
});

describe('snoozing', () => {
  test('a snoozed High task starts nagging at the snooze time, with no advance reminders', () => {
    const birthday = makeTask({
      id: 'snoozed',
      priority: 'high',
      category: 'birthdays',
      dueAt: at(2026, 5, 10, 9),
      snoozedUntil: at(2026, 5, 1, 11),
      completedAt: null,
    });
    const plan = buildNotificationPlan([birthday], SETTINGS, NOW, { perTaskNagCap: 2 });
    expect(plan).toHaveLength(2);
    expect(plan[0]!.triggerAt).toBe(new Date(at(2026, 5, 1, 11)).getTime());
    expect(plan.every((item) => item.kind === 'nag')).toBe(true);
  });

  test('a snoozed Medium task gets one alert at the snooze time', () => {
    const task = makeTask({
      id: 'm-snooze',
      priority: 'medium',
      dueAt: at(2026, 5, 1, 9),
      snoozedUntil: at(2026, 5, 1, 12),
    });
    const plan = buildNotificationPlan([task], SETTINGS, NOW);
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({
      identifier: 'hz_m-snooze_snooze',
      kind: 'reminder',
      categoryIdentifier: CATEGORY_TASK_ACTIONS,
    });
    expect(plan[0]!.triggerAt).toBe(new Date(at(2026, 5, 1, 12)).getTime());
  });

  test('snooze actions compute the right wall-clock times', () => {
    const now = new Date(2026, 5, 1, 14, 15, 0, 0);
    expect(snoozeUntil(now, ACTION_SNOOZE_1H).getTime()).toBe(now.getTime() + 3_600_000);
    const tomorrow = snoozeUntil(now, ACTION_SNOOZE_TOMORROW);
    expect([tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), tomorrow.getHours(), tomorrow.getMinutes()]).toEqual([
      2026, 5, 2, 9, 0,
    ]);
    // Crossing a month boundary still lands on the next calendar day at 9:00.
    const endOfMonth = new Date(2026, 5, 30, 23, 50, 0, 0);
    const next = snoozeUntil(endOfMonth, ACTION_SNOOZE_TOMORROW);
    expect([next.getMonth(), next.getDate(), next.getHours()]).toEqual([6, 1, 9]);
  });
});

describe('notification response helpers', () => {
  test('maps only supported action identifiers', () => {
    expect(actionFromResponse(ACTION_MARK_DONE)).toBe(ACTION_MARK_DONE);
    expect(actionFromResponse(ACTION_SNOOZE_1H)).toBe(ACTION_SNOOZE_1H);
    expect(actionFromResponse(ACTION_SNOOZE_TOMORROW)).toBe(ACTION_SNOOZE_TOMORROW);
    expect(actionFromResponse('expo.modules.notifications.actions.DEFAULT')).toBeNull();
    expect(actionFromResponse('UNKNOWN')).toBeNull();
  });

  test('reads the opaque task id and rejects malformed data', () => {
    expect(taskIdFromNotificationData({ taskId: 'abc' })).toBe('abc');
    expect(taskIdFromNotificationData({ taskId: '' })).toBeNull();
    expect(taskIdFromNotificationData({ taskId: 5 })).toBeNull();
    expect(taskIdFromNotificationData(null)).toBeNull();
    expect(taskIdFromNotificationData('abc')).toBeNull();
  });
});
