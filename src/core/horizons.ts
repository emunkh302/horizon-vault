import type { Category, Priority, Task } from '../types/models';
import { PRIORITY_RANK } from '../types/models';
import { dayDiff, isSameDay, parseDate } from './dates';
import { nextActionAt } from './taskSchedule';

export type HorizonKey =
  | 'overdue'
  | 'today'
  | 'soon'
  | 'week'
  | 'month'
  | 'year'
  | 'someday'
  | 'later';

export interface HorizonDefinition {
  key: HorizonKey;
  label: string;
  hint: string;
  tone: 'danger' | 'accent' | 'neutral' | 'violet';
}

export const HORIZON_DEFINITIONS: HorizonDefinition[] = [
  { key: 'overdue', label: 'Overdue', hint: 'Needs attention first', tone: 'danger' },
  { key: 'today', label: 'Today', hint: 'Due before midnight', tone: 'accent' },
  { key: 'soon', label: 'Soon', hint: 'Next 3 days', tone: 'accent' },
  { key: 'week', label: 'This Week', hint: 'Before Sunday ends', tone: 'neutral' },
  { key: 'month', label: 'This Month', hint: 'Rest of the month', tone: 'neutral' },
  { key: 'year', label: 'This Year', hint: 'Later this year', tone: 'violet' },
  { key: 'someday', label: 'Someday', hint: 'No due date', tone: 'neutral' },
  { key: 'later', label: 'Later', hint: 'Next year and beyond', tone: 'violet' },
];

export const HORIZON_KEYS = HORIZON_DEFINITIONS.map((item) => item.key);

export interface TaskFilters {
  priority: Priority | 'all';
  category: Category | 'all';
  query: string;
}

export const EMPTY_FILTERS: TaskFilters = {
  priority: 'all',
  category: 'all',
  query: '',
};

export interface HorizonSection extends HorizonDefinition {
  tasks: Task[];
}

/**
 * Put a due date in exactly one time horizon. The order of checks resolves
 * overlap: for example, a task due Monday when today is Friday is "Soon",
 * not "This Week".
 */
export function classifyDueDate(dueAt: string | null, now: Date = new Date()): HorizonKey {
  const due = parseDate(dueAt);
  if (!due) return 'someday';
  if (due.getTime() < now.getTime()) return 'overdue';
  if (isSameDay(due, now)) return 'today';

  const delta = dayDiff(now, due);
  if (delta <= 3) return 'soon';

  const daysUntilSunday = (7 - now.getDay()) % 7;
  if (delta <= daysUntilSunday) return 'week';

  if (due.getFullYear() === now.getFullYear()) {
    if (due.getMonth() === now.getMonth()) return 'month';
    return 'year';
  }

  return 'later';
}

export function isTaskOverdue(
  task: Pick<Task, 'dueAt' | 'completedAt'> & { steps?: Task['steps'] },
  now: Date,
): boolean {
  if (task.completedAt) return false;
  const due = nextActionAt(task);
  return due !== null && due.getTime() < now.getTime();
}

/**
 * Sort order inside a horizon:
 * 1. Overdue first
 * 2. Priority: High > Medium > Low
 * 3. Due time: soonest first
 * 4. Title as a stable tie-breaker
 */
export function compareTasks(a: Task, b: Task, now: Date): number {
  const aOverdue = isTaskOverdue(a, now) ? 0 : 1;
  const bOverdue = isTaskOverdue(b, now) ? 0 : 1;
  if (aOverdue !== bOverdue) return aOverdue - bOverdue;

  const priority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (priority !== 0) return priority;

  const aDue = nextActionAt(a)?.getTime() ?? Number.POSITIVE_INFINITY;
  const bDue = nextActionAt(b)?.getTime() ?? Number.POSITIVE_INFINITY;
  if (aDue !== bDue) return aDue - bDue;

  const byTitle = a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
  if (byTitle !== 0) return byTitle;
  return a.id.localeCompare(b.id);
}

export function sortTasks(tasks: Task[], now: Date): Task[] {
  return [...tasks].sort((a, b) => compareTasks(a, b, now));
}

export function matchesFilters(task: Task, filters: TaskFilters): boolean {
  if (filters.priority !== 'all' && task.priority !== filters.priority) return false;
  if (filters.category !== 'all' && task.category !== filters.category) return false;
  const query = filters.query.trim().toLowerCase();
  if (query.length > 0) {
    const haystack = `${task.title}\n${task.notes}`.toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  return true;
}

/**
 * Build every horizon in display order. Only active (not completed) tasks are
 * included. Empty horizons are still returned so callers can show counts.
 */
export function buildHorizonSections(
  tasks: Task[],
  now: Date = new Date(),
  filters: TaskFilters = EMPTY_FILTERS,
): HorizonSection[] {
  const buckets = new Map<HorizonKey, Task[]>();
  for (const definition of HORIZON_DEFINITIONS) {
    buckets.set(definition.key, []);
  }

  for (const task of tasks) {
    if (task.completedAt) continue;
    if (!matchesFilters(task, filters)) continue;
    const key = classifyDueDate(nextActionAt(task)?.toISOString() ?? null, now);
    buckets.get(key)!.push(task);
  }

  return HORIZON_DEFINITIONS.map((definition) => ({
    ...definition,
    tasks: sortTasks(buckets.get(definition.key) ?? [], now),
  }));
}

export function countActiveTasks(tasks: Task[], now: Date): {
  overdue: number;
  today: number;
  high: number;
  total: number;
} {
  let overdue = 0;
  let today = 0;
  let high = 0;
  let total = 0;
  for (const task of tasks) {
    if (task.completedAt) continue;
    total += 1;
    if (task.priority === 'high') high += 1;
    const key = classifyDueDate(nextActionAt(task)?.toISOString() ?? null, now);
    if (key === 'overdue') overdue += 1;
    if (key === 'today') today += 1;
  }
  return { overdue, today, high, total };
}
