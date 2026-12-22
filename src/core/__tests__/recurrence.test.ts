import { describe, expect, test } from 'bun:test';

import {
  createRecurrence,
  describeRecurrence,
  nextOccurrenceAfter,
  normalizeRecurrence,
} from '../recurrence';
import type { RecurrenceRule } from '../../types/models';

function local(year: number, monthIndex: number, day: number, hour = 9, minute = 0): Date {
  return new Date(year, monthIndex, day, hour, minute, 0, 0);
}

function expectLocal(actual: Date | null, year: number, monthIndex: number, day: number, hour = 9, minute = 0) {
  expect(actual).not.toBeNull();
  expect(actual!.getFullYear()).toBe(year);
  expect(actual!.getMonth()).toBe(monthIndex);
  expect(actual!.getDate()).toBe(day);
  expect(actual!.getHours()).toBe(hour);
  expect(actual!.getMinutes()).toBe(minute);
}

describe('recurring date engine', () => {
  test('daily, weekly, biweekly, and none', () => {
    const due = local(2026, 0, 31);
    expectLocal(nextOccurrenceAfter(due, { type: 'daily' }), 2026, 1, 1);
    expectLocal(nextOccurrenceAfter(due, { type: 'weekly' }), 2026, 1, 7);
    expectLocal(nextOccurrenceAfter(due, { type: 'biweekly' }), 2026, 1, 14);
    expect(nextOccurrenceAfter(due, { type: 'none' })).toBeNull();
  });

  test('monthly on the 31st clamps to February, then returns to the 31st', () => {
    const due = local(2026, 0, 31);
    const rule = normalizeRecurrence({ type: 'monthly' }, due);
    expect(rule.anchorDay).toBe(31);

    const february = nextOccurrenceAfter(due, rule);
    expectLocal(february, 2026, 1, 28);

    const march = nextOccurrenceAfter(february!, rule);
    expectLocal(march, 2026, 2, 31);
  });

  test('monthly handles leap-year February and April', () => {
    const jan2028 = local(2028, 0, 31);
    const rule = normalizeRecurrence({ type: 'monthly' }, jan2028);
    expectLocal(nextOccurrenceAfter(jan2028, rule), 2028, 1, 29);
    expectLocal(nextOccurrenceAfter(local(2026, 2, 31), rule), 2026, 3, 30);
  });

  test('custom interval every 3 months keeps the anchor day', () => {
    const due = local(2026, 0, 31);
    const rule = normalizeRecurrence(createRecurrence('custom', { interval: 3, unit: 'months' }), due);
    const april = nextOccurrenceAfter(due, rule);
    expectLocal(april, 2026, 3, 30);
    const july = nextOccurrenceAfter(april!, rule);
    expectLocal(july, 2026, 6, 31);
  });

  test('yearly rules handle 29 February across leap and non-leap years', () => {
    const leapDay = local(2024, 1, 29);
    const rule = normalizeRecurrence({ type: 'yearly' }, leapDay);
    expect(rule.anchorDay).toBe(29);
    expect(rule.anchorMonth).toBe(2);

    expectLocal(nextOccurrenceAfter(leapDay, rule), 2025, 1, 28);
    expectLocal(nextOccurrenceAfter(leapDay, rule, local(2027, 11, 31)), 2028, 1, 29);
    expectLocal(nextOccurrenceAfter(leapDay, rule, local(2028, 2, 1)), 2029, 1, 28);
  });

  test('yearly birthdays keep their month and day', () => {
    const due = local(2026, 8, 15, 8, 30);
    const rule = normalizeRecurrence({ type: 'yearly' }, due);
    expectLocal(nextOccurrenceAfter(due, rule), 2027, 8, 15, 8, 30);
    expectLocal(
      nextOccurrenceAfter(due, rule, local(2030, 0, 1)),
      2030,
      8,
      15,
      8,
      30,
    );
  });

  test('completing early advances from the due date, not from today', () => {
    const due = local(2026, 0, 15);
    const doneEarly = local(2026, 0, 10);
    const rule = normalizeRecurrence({ type: 'monthly' }, due);
    expectLocal(nextOccurrenceAfter(due, rule, doneEarly), 2026, 1, 15);
  });

  test('completing a late task skips missed occurrences', () => {
    const due = local(2026, 0, 15);
    const doneLate = local(2026, 2, 20);
    const rule = normalizeRecurrence({ type: 'monthly' }, due);
    expectLocal(nextOccurrenceAfter(due, rule, doneLate), 2026, 3, 15);
  });

  test('day-based custom intervals keep local wall-clock time', () => {
    const due = local(2026, 9, 31, 23, 45);
    const rule = normalizeRecurrence(createRecurrence('custom', { interval: 10, unit: 'days' }), due);
    const next = nextOccurrenceAfter(due, rule);
    expectLocal(next, 2026, 10, 10, 23, 45);
  });

  test('normalization removes irrelevant anchors and clamps custom intervals', () => {
    const weekly = normalizeRecurrence(
      { type: 'weekly', anchorDay: 31, anchorMonth: 2 },
      local(2026, 0, 31),
    );
    expect(weekly).toEqual({ type: 'weekly' });

    const custom = createRecurrence('custom', { interval: 500, unit: 'weeks' });
    expect(custom.interval).toBe(99);
    expect(createRecurrence('custom', { interval: -4 }).interval).toBe(1);
    expect(createRecurrence('custom').unit).toBe('months');
  });

  test('descriptions are readable', () => {
    expect(describeRecurrence({ type: 'none' })).toBe('Does not repeat');
    expect(describeRecurrence({ type: 'biweekly' })).toBe('Every 2 weeks');
    expect(describeRecurrence({ type: 'monthly', anchorDay: 31 })).toBe('Every month on day 31');
    expect(describeRecurrence({ type: 'yearly' })).toBe('Every year');
    expect(describeRecurrence({ type: 'custom', interval: 3, unit: 'months' } as RecurrenceRule)).toBe(
      'Every 3 months',
    );
  });
});
