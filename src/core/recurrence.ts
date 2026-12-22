import type { RecurrenceRule, RecurrenceType, RecurrenceUnit } from '../types/models';
import { daysInMonth } from './dates';

export interface RecurrencePreset {
  type: RecurrenceType;
  label: string;
  hint: string;
}

export const RECURRENCE_PRESETS: RecurrencePreset[] = [
  { type: 'none', label: 'Does not repeat', hint: 'One-time task' },
  { type: 'daily', label: 'Every day', hint: 'Daily' },
  { type: 'weekly', label: 'Every week', hint: 'Same weekday' },
  { type: 'biweekly', label: 'Every 2 weeks', hint: 'Same weekday' },
  { type: 'monthly', label: 'Every month', hint: 'Same day of the month' },
  { type: 'yearly', label: 'Every year', hint: 'Same date each year' },
  { type: 'custom', label: 'Custom interval', hint: 'Choose a number and unit' },
];

export const RECURRENCE_UNITS: { unit: RecurrenceUnit; label: string }[] = [
  { unit: 'days', label: 'Days' },
  { unit: 'weeks', label: 'Weeks' },
  { unit: 'months', label: 'Months' },
  { unit: 'years', label: 'Years' },
];

export function createRecurrence(
  type: RecurrenceType,
  options: { interval?: number; unit?: RecurrenceUnit } = {},
): RecurrenceRule {
  if (type === 'custom') {
    return {
      type,
      interval: Math.max(1, Math.min(99, Math.round(options.interval ?? 3))),
      unit: options.unit ?? 'months',
    };
  }
  return { type };
}

function clampInterval(value: number | undefined): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(999, Math.round(value as number)));
}

function resolveStep(rule: RecurrenceRule): { unit: RecurrenceUnit; interval: number } | null {
  switch (rule.type) {
    case 'none':
      return null;
    case 'daily':
      return { unit: 'days', interval: 1 };
    case 'weekly':
      return { unit: 'weeks', interval: 1 };
    case 'biweekly':
      return { unit: 'weeks', interval: 2 };
    case 'monthly':
      return { unit: 'months', interval: 1 };
    case 'yearly':
      return { unit: 'years', interval: 1 };
    case 'custom':
      return { unit: rule.unit ?? 'months', interval: clampInterval(rule.interval) };
    default:
      return null;
  }
}

/**
 * Store the day-of-month and month of the first due date in the rule.
 * The anchors keep "every month on the 31st" fixed at 31 after February.
 */
export function normalizeRecurrence(rule: RecurrenceRule, due: Date | null): RecurrenceRule {
  if (rule.type === 'none') return { type: 'none' };
  const step = resolveStep(rule);
  if (!step) return { type: 'none' };

  const normalized: RecurrenceRule = {
    type: rule.type,
    anchorDay: rule.anchorDay ?? due?.getDate(),
  };

  if (rule.type === 'custom') {
    normalized.interval = step.interval;
    normalized.unit = step.unit;
  }

  if (step.unit === 'years') {
    normalized.anchorMonth = rule.anchorMonth ?? (due ? due.getMonth() + 1 : undefined);
  }

  // Days/weeks do not use anchors. Removing them keeps stored data tidy.
  if (step.unit === 'days' || step.unit === 'weeks') {
    delete normalized.anchorDay;
    delete normalized.anchorMonth;
  }

  return normalized;
}

function stepOnce(date: Date, rule: RecurrenceRule): Date | null {
  const step = resolveStep(rule);
  if (!step) return null;

  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = date.getSeconds();
  const ms = date.getMilliseconds();

  if (step.unit === 'days' || step.unit === 'weeks') {
    const days = step.unit === 'weeks' ? step.interval * 7 : step.interval;
    return new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() + days,
      hours,
      minutes,
      seconds,
      ms,
    );
  }

  if (step.unit === 'months') {
    const totalMonths = date.getFullYear() * 12 + date.getMonth() + step.interval;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = ((totalMonths % 12) + 12) % 12;
    const wantedDay = rule.anchorDay ?? date.getDate();
    const targetDay = Math.min(Math.max(1, wantedDay), daysInMonth(targetYear, targetMonth));
    return new Date(targetYear, targetMonth, targetDay, hours, minutes, seconds, ms);
  }

  // Years: clamp 29 February to 28 February in non-leap years. The anchor
  // restores 29 February at the next leap year.
  const targetYear = date.getFullYear() + step.interval;
  const targetMonth =
    rule.anchorMonth != null ? Math.min(12, Math.max(1, rule.anchorMonth)) - 1 : date.getMonth();
  const wantedDay = rule.anchorDay ?? date.getDate();
  const targetDay = Math.min(Math.max(1, wantedDay), daysInMonth(targetYear, targetMonth));
  return new Date(targetYear, targetMonth, targetDay, hours, minutes, seconds, ms);
}

/**
 * Next occurrence after `due`, skipping any occurrences that are not later
 * than `after` (normally "now"). Returns null for a non-recurring rule.
 */
export function nextOccurrenceAfter(
  due: Date,
  rule: RecurrenceRule,
  after: Date = due,
): Date | null {
  if (rule.type === 'none' || Number.isNaN(due.getTime())) return null;
  if (!resolveStep(rule)) return null;

  let candidate = stepOnce(due, rule);
  let guard = 0;
  while (candidate && candidate.getTime() <= after.getTime() && guard < 10_000) {
    candidate = stepOnce(candidate, rule);
    guard += 1;
  }
  return candidate;
}

export function describeRecurrence(rule: RecurrenceRule): string {
  const step = resolveStep(rule);
  if (!step) return 'Does not repeat';
  const { unit, interval } = step;

  const unitLabel: Record<RecurrenceUnit, [string, string]> = {
    days: ['day', 'days'],
    weeks: ['week', 'weeks'],
    months: ['month', 'months'],
    years: ['year', 'years'],
  };
  const [singular, plural] = unitLabel[unit];
  let text = interval === 1 ? `Every ${singular}` : `Every ${interval} ${plural}`;

  if (unit === 'months' && rule.anchorDay && rule.anchorDay > 28) {
    text += ` on day ${rule.anchorDay}`;
  }
  return text;
}
