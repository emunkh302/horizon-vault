import type { Category, Task, TaskStep } from '../types/models';
import { MS_MINUTE, parseDate } from './dates';

/** Bills and rent tasks start reminding at least 3 days early by default. */
export const BILLS_LEAD_MINUTES = 3 * 24 * 60;
/** Other scheduled tasks start 2 hours early by default. */
export const DEFAULT_LEAD_MINUTES = 2 * 60;
export const MAX_LEAD_MINUTES = 7 * 24 * 60;
export const MAX_STEP_WAIT_MINUTES = 24 * 60;
export const MAX_STEPS = 50;

export function defaultLeadMinutes(category: Category): number {
  if (category === 'birthdays') return 0;
  if (category === 'bills') return BILLS_LEAD_MINUTES;
  return DEFAULT_LEAD_MINUTES;
}

export function clampLeadMinutes(value: unknown, category: Category): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return defaultLeadMinutes(category);
  return Math.max(0, Math.min(MAX_LEAD_MINUTES, Math.round(value)));
}

export function clampStepWait(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_STEP_WAIT_MINUTES, Math.round(value)));
}

function normalizeSteps(rawSteps: unknown): TaskStep[] {
  if (!Array.isArray(rawSteps)) return [];
  const steps: TaskStep[] = [];
  for (const entry of rawSteps.slice(0, MAX_STEPS)) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Partial<TaskStep>;
    const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 200) : '';
    if (!text) continue;
    const id = typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : '';
    if (!id) continue;
    steps.push({
      id,
      text,
      waitMinutes: clampStepWait(raw.waitMinutes),
      completedAt: parseDate(raw.completedAt)?.toISOString() ?? null,
    });
  }
  return steps;
}

/** Fill fields added after the first release so old vaults and backups stay valid. */
export function normalizeTask(task: Task): Task {
  const steps = normalizeSteps(task.steps);
  const keepAlerting =
    typeof task.keepAlerting === 'boolean'
      ? task.keepAlerting || steps.length > 0
      : task.priority === 'high' || steps.length > 0;
  return {
    ...task,
    remindBeforeMinutes: clampLeadMinutes(task.remindBeforeMinutes, task.category),
    keepAlerting,
    steps,
  };
}

export function getTaskSteps(task: { steps?: Task['steps'] }): TaskStep[] {
  return Array.isArray(task.steps) ? task.steps : [];
}

export function nextIncompleteStepIndex(task: { steps?: Task['steps'] }): number {
  return getTaskSteps(task).findIndex((step) => !step.completedAt);
}

export interface NextActionDue {
  due: Date | null;
  isStep: boolean;
  stepIndex: number | null;
  waitMinutes: number | null;
}

/**
 * Time of the next action for a task. For a routine with steps, the first
 * incomplete step is due at the task due time; every later step is due after
 * the previous step's wait period. This keeps a routine out of "Overdue"
 * during a planned break between steps.
 */
export function getNextActionDue(
  task: Pick<Task, 'dueAt'> & { steps?: Task['steps'] },
): NextActionDue {
  const baseDue = parseDate(task.dueAt);
  const steps = getTaskSteps(task);
  if (steps.length === 0) {
    return { due: baseDue, isStep: false, stepIndex: null, waitMinutes: null };
  }
  const index = nextIncompleteStepIndex(task);
  if (index <= 0) {
    return { due: baseDue, isStep: true, stepIndex: index === -1 ? null : index, waitMinutes: null };
  }
  const previous = steps[index - 1]!;
  const completed = parseDate(previous.completedAt);
  const waitMinutes = clampStepWait(previous.waitMinutes);
  if (!completed || !baseDue) {
    return { due: baseDue, isStep: true, stepIndex: index, waitMinutes };
  }
  return {
    due: new Date(completed.getTime() + waitMinutes * MS_MINUTE),
    isStep: true,
    stepIndex: index,
    waitMinutes,
  };
}

export function nextActionAt(
  task: Pick<Task, 'dueAt'> & { steps?: Task['steps'] },
): Date | null {
  return getNextActionDue(task).due;
}

export function formatWaitMinutes(minutes: number): string {
  const value = Math.max(0, Math.round(minutes));
  if (value < 60) return `${value} min`;
  if (value % 60 === 0) return `${value / 60} hr`;
  return `${Math.floor(value / 60)} hr ${value % 60} min`;
}

export function describeLeadMinutes(minutes: number): string {
  const value = Math.max(0, Math.round(minutes));
  if (value === 0) return 'At due time';
  if (value < 60) return `${value} min early`;
  if (value % 1440 === 0) {
    const days = value / 1440;
    return `${days} ${days === 1 ? 'day' : 'days'} early`;
  }
  if (value % 60 === 0) {
    const hours = value / 60;
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} early`;
  }
  return `${Math.floor(value / 60)} hr ${value % 60} min early`;
}
