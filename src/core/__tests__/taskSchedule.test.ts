import { describe, expect, test } from 'bun:test';

import {
  BILLS_LEAD_MINUTES,
  DEFAULT_LEAD_MINUTES,
  defaultLeadMinutes,
  getNextActionDue,
  normalizeTask,
} from '../taskSchedule';
import { buildHorizonSections, isTaskOverdue } from '../horizons';
import type { Task } from '../../types/models';

function local(year: number, monthIndex: number, day: number, hour = 9, minute = 0): Date {
  return new Date(year, monthIndex, day, hour, minute, 0, 0);
}

function makeTask(overrides: Partial<Task> = {}): Task {
  const stamp = local(2026, 0, 1).toISOString();
  return {
    id: 'task-1',
    title: 'Task',
    notes: '',
    dueAt: null,
    priority: 'medium',
    category: 'personal',
    recurrence: { type: 'none' },
    remindBeforeMinutes: 0,
    keepAlerting: false,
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

describe('early reminder defaults', () => {
  test('bills default to 3 days early and other tasks to 2 hours', () => {
    expect(defaultLeadMinutes('bills')).toBe(BILLS_LEAD_MINUTES);
    expect(defaultLeadMinutes('personal')).toBe(DEFAULT_LEAD_MINUTES);
    expect(defaultLeadMinutes('birthdays')).toBe(0);
    expect(BILLS_LEAD_MINUTES).toBe(4320);
    expect(DEFAULT_LEAD_MINUTES).toBe(120);
  });

  test('normalizeTask fills fields missing from old vault records', () => {
    const old = makeTask({ category: 'bills', priority: 'high' }) as Partial<Task>;
    delete old.remindBeforeMinutes;
    delete old.keepAlerting;
    delete old.steps;
    const normalized = normalizeTask(old as Task);
    expect(normalized.remindBeforeMinutes).toBe(4320);
    expect(normalized.keepAlerting).toBe(true);
    expect(normalized.steps).toEqual([]);
  });

  test('routine tasks always keep alerting', () => {
    const task = makeTask({
      keepAlerting: false,
      steps: [{ id: 's1', text: 'Take dose 1', waitMinutes: 15, completedAt: null }],
    });
    expect(normalizeTask(task).keepAlerting).toBe(true);
  });
});

describe('routine step schedule', () => {
  const steps = [
    { id: 's1', text: 'Take dose 1', waitMinutes: 15, completedAt: null },
    { id: 's2', text: 'Take dose 2', waitMinutes: 15, completedAt: null },
    { id: 's3', text: 'Take dose 3', waitMinutes: 0, completedAt: null },
  ];

  test('next action time follows each step completion and wait', () => {
    const task = makeTask({
      dueAt: local(2026, 5, 2, 8).toISOString(),
      steps: steps.map((step) => ({ ...step })),
    });

    expect(getNextActionDue(task)).toMatchObject({
      isStep: true,
      stepIndex: 0,
      due: local(2026, 5, 2, 8),
    });

    task.steps[0]!.completedAt = local(2026, 5, 2, 8, 5).toISOString();
    expect(getNextActionDue(task)).toMatchObject({
      isStep: true,
      stepIndex: 1,
      due: local(2026, 5, 2, 8, 20),
    });

    task.steps[1]!.completedAt = local(2026, 5, 2, 8, 22).toISOString();
    expect(getNextActionDue(task)).toMatchObject({
      isStep: true,
      stepIndex: 2,
      due: local(2026, 5, 2, 8, 37),
    });

    task.steps[2]!.completedAt = local(2026, 5, 2, 8, 40).toISOString();
    expect(getNextActionDue(task)).toMatchObject({ isStep: true, stepIndex: null });
  });

  test('a planned break between steps does not make the todo overdue', () => {
    const task = makeTask({
      dueAt: local(2026, 5, 2, 8).toISOString(),
      steps: steps.map((step) => ({ ...step })),
    });
    task.steps[0]!.completedAt = local(2026, 5, 2, 8, 4).toISOString();

    // 8:10 is during the 15-minute wait; step 2 is due at 8:19.
    const duringBreak = local(2026, 5, 2, 8, 10);
    expect(isTaskOverdue(task, duringBreak)).toBe(false);
    const sections = buildHorizonSections([task], duringBreak);
    expect(sections.find((section) => section.key === 'today')?.tasks).toHaveLength(1);
    expect(sections.find((section) => section.key === 'overdue')?.tasks).toHaveLength(0);

    // After 8:19 the current step is overdue.
    const afterDue = local(2026, 5, 2, 8, 20);
    expect(isTaskOverdue(task, afterDue)).toBe(true);
  });
});
