import { describe, expect, test } from 'bun:test';

import {
  buildHorizonSections,
  classifyDueDate,
  compareTasks,
  countActiveTasks,
  sortTasks,
  type TaskFilters,
} from '../horizons';
import type { Category, Priority, Task } from '../../types/models';

let idCounter = 0;

function makeTask(overrides: Partial<Task> = {}): Task {
  idCounter += 1;
  const now = new Date(2026, 5, 1, 8, 0, 0).toISOString();
  return {
    id: `task-${idCounter}`,
    title: `Task ${idCounter}`,
    notes: '',
    dueAt: null,
    priority: 'medium',
    category: 'personal',
    recurrence: { type: 'none' },
    remindBeforeMinutes: 0,
    keepAlerting: overrides.priority === 'high',
    steps: [],
    vaultItemId: null,
    seriesId: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    snoozedUntil: null,
    ...overrides,
  };
}

function at(year: number, monthIndex: number, day: number, hour = 9, minute = 0): string {
  return new Date(year, monthIndex, day, hour, minute, 0, 0).toISOString();
}

describe('time horizon classification', () => {
  // Tuesday, 22 December 2026, 10:00 local time.
  const now = new Date(2026, 11, 22, 10, 0, 0, 0);

  test('places every due date into one horizon', () => {
    expect(classifyDueDate(null, now)).toBe('someday');
    expect(classifyDueDate(at(2026, 11, 21, 9), now)).toBe('overdue');
    expect(classifyDueDate(at(2026, 11, 22, 8), now)).toBe('overdue');
    expect(classifyDueDate(at(2026, 11, 22, 18), now)).toBe('today');
    expect(classifyDueDate(at(2026, 11, 23, 9), now)).toBe('soon');
    expect(classifyDueDate(at(2026, 11, 25, 9), now)).toBe('soon');
    expect(classifyDueDate(at(2026, 11, 26, 9), now)).toBe('week');
    expect(classifyDueDate(at(2026, 11, 27, 9), now)).toBe('week');
    expect(classifyDueDate(at(2026, 11, 28, 9), now)).toBe('month');
    expect(classifyDueDate(at(2026, 11, 31, 23), now)).toBe('month');
    expect(classifyDueDate(at(2027, 0, 5, 9), now)).toBe('later');
  });

  test('a new year uses the calendar year for This Year', () => {
    const january = new Date(2026, 0, 5, 10, 0, 0, 0); // Monday
    expect(classifyDueDate(at(2026, 0, 6, 9), january)).toBe('soon');
    expect(classifyDueDate(at(2026, 0, 8, 9), january)).toBe('soon');
    expect(classifyDueDate(at(2026, 0, 9, 9), january)).toBe('week');
    expect(classifyDueDate(at(2026, 0, 11, 9), january)).toBe('week');
    expect(classifyDueDate(at(2026, 0, 12, 9), january)).toBe('month');
    expect(classifyDueDate(at(2026, 5, 1, 9), january)).toBe('year');
    expect(classifyDueDate(at(2027, 0, 1, 9), january)).toBe('later');
  });
});

describe('sorting inside a horizon', () => {
  const now = new Date(2026, 5, 1, 10, 0, 0, 0);

  test('overdue first, then High > Medium > Low, then soonest due', () => {
    const overdueLow = makeTask({ title: 'Overdue low', dueAt: at(2026, 4, 30), priority: 'low' });
    const highLater = makeTask({ title: 'High later', dueAt: at(2026, 5, 5), priority: 'high' });
    const highSooner = makeTask({ title: 'High sooner', dueAt: at(2026, 5, 2), priority: 'high' });
    const medium = makeTask({ title: 'Medium', dueAt: at(2026, 5, 1, 12), priority: 'medium' });
    const low = makeTask({ title: 'Low', dueAt: at(2026, 5, 1, 11), priority: 'low' });
    const noDueHigh = makeTask({ title: 'No due high', priority: 'high' });

    const sorted = sortTasks([low, highLater, medium, highSooner, noDueHigh, overdueLow], now);
    expect(sorted.map((task) => task.title)).toEqual([
      'Overdue low',
      'High sooner',
      'High later',
      'No due high',
      'Medium',
      'Low',
    ]);
    expect(compareTasks(overdueLow, highSooner, now)).toBeLessThan(0);
  });
});

describe('horizon sections and filters', () => {
  const now = new Date(2026, 11, 22, 10, 0, 0, 0);

  const tasks = [
    makeTask({ title: 'Overdue tax bill', dueAt: at(2026, 11, 20), priority: 'high', category: 'bills' }),
    makeTask({ title: 'Buy milk', dueAt: at(2026, 11, 22, 18), priority: 'low', category: 'personal' }),
    makeTask({ title: 'Pay rent today', dueAt: at(2026, 11, 22, 17), priority: 'high', category: 'bills' }),
    makeTask({ title: 'Dentist', dueAt: at(2026, 11, 24, 9), priority: 'medium', category: 'personal' }),
    makeTask({ title: "Mom's birthday", dueAt: at(2026, 11, 28, 9), priority: 'high', category: 'birthdays' }),
    makeTask({ title: 'Someday idea', priority: 'low', category: 'personal', notes: 'maybe a trip' }),
    makeTask({ title: 'Finished task', dueAt: at(2026, 11, 21), completedAt: at(2026, 11, 21) }),
  ];

  test('required sections stay in order with Overdue pinned first', () => {
    const sections = buildHorizonSections(tasks, now);
    expect(sections.slice(0, 7).map((section) => section.key)).toEqual([
      'overdue',
      'today',
      'soon',
      'week',
      'month',
      'year',
      'someday',
    ]);
    expect(sections[0]!.label).toBe('Overdue');
    expect(sections[0]!.tasks.map((task) => task.title)).toEqual(['Overdue tax bill']);
    expect(sections[1]!.tasks.map((task) => task.title)).toEqual(['Pay rent today', 'Buy milk']);
    expect(sections[2]!.tasks.map((task) => task.title)).toEqual(['Dentist']);
    // 28 December is a Monday: after Soon, in the same month, but not this week.
    expect(sections[3]!.tasks).toEqual([]);
    expect(sections[4]!.tasks.map((task) => task.title)).toEqual(["Mom's birthday"]);
    expect(sections[5]!.tasks).toEqual([]);
    expect(sections[6]!.tasks.map((task) => task.title)).toEqual(['Someday idea']);
    // Completed tasks never appear.
    expect(sections.flatMap((section) => section.tasks).some((task) => task.title === 'Finished task')).toBe(false);
  });

  test('filters combine priority, category, and text search', () => {
    const priorityOnly: TaskFilters = { priority: 'high', category: 'all', query: '' };
    expect(
      buildHorizonSections(tasks, now, priorityOnly).flatMap((section) => section.tasks.map((task) => task.title)),
    ).toEqual(["Overdue tax bill", 'Pay rent today', "Mom's birthday"]);

    const categoryOnly: TaskFilters = { priority: 'all', category: 'personal', query: '' };
    expect(
      buildHorizonSections(tasks, now, categoryOnly)
        .flatMap((section) => section.tasks.map((task) => task.title))
        .sort(),
    ).toEqual(['Buy milk', 'Dentist', 'Someday idea'].sort());

    const queryOnly: TaskFilters = { priority: 'all', category: 'all', query: 'TRIP' };
    expect(
      buildHorizonSections(tasks, now, queryOnly).flatMap((section) => section.tasks.map((task) => task.title)),
    ).toEqual(['Someday idea']);

    const combined: TaskFilters = { priority: 'high', category: 'bills', query: 'rent' };
    expect(
      buildHorizonSections(tasks, now, combined).flatMap((section) => section.tasks.map((task) => task.title)),
    ).toEqual(['Pay rent today']);
  });

  test('summary counts only active tasks', () => {
    expect(countActiveTasks(tasks, now)).toEqual({ overdue: 1, today: 2, high: 3, total: 6 });
  });
});
