export type Priority = 'high' | 'medium' | 'low';

export type Category = 'bills' | 'birthdays' | 'personal' | 'checklists' | 'vault';

export type RecurrenceType =
  | 'none'
  | 'daily'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'yearly'
  | 'custom';

export type RecurrenceUnit = 'days' | 'weeks' | 'months' | 'years';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface RecurrenceRule {
  type: RecurrenceType;
  /** Used only by the custom rule. */
  interval?: number;
  /** Used only by the custom rule. */
  unit?: RecurrenceUnit;
  /** Keeps "monthly on the 31st" stable across short months. */
  anchorDay?: number;
  /** 1-12. Keeps a yearly date stable. */
  anchorMonth?: number;
}

export interface TaskStep {
  id: string;
  text: string;
  /** Minutes to wait after this step is done before the next step is due. */
  waitMinutes: number;
  completedAt: string | null;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  /** Local wall-clock time encoded as an ISO timestamp. Null means no due date. */
  dueAt: string | null;
  priority: Priority;
  category: Category;
  recurrence: RecurrenceRule;
  /** Minutes before the due time to start early reminders. 0 means at due time. */
  remindBeforeMinutes: number;
  /** Repeat and escalate until the task is done; overdue alerts use the critical channel. */
  keepAlerting: boolean;
  /** Ordered routine steps, such as timed medicine doses. Empty for normal tasks. */
  steps: TaskStep[];
  /** Opaque reference only. Vault text never enters a task or a notification. */
  vaultItemId: string | null;
  seriesId: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  snoozedUntil: string | null;
}

export interface ChecklistItem {
  id: string;
  taskId: string;
  text: string;
  done: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface VaultItem {
  id: string;
  title: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  linkedTaskId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  autoLockSeconds: number;
  nagIntervalMinutes: number;
  biometricEnabled: boolean;
  notificationsEnabled: boolean;
  theme: ThemePreference;
}

export const DEFAULT_SETTINGS: Settings = {
  autoLockSeconds: 30,
  nagIntervalMinutes: 120,
  biometricEnabled: true,
  notificationsEnabled: true,
  theme: 'system',
};

export const AUTO_LOCK_OPTIONS: { label: string; value: number }[] = [
  { label: 'Immediate', value: 0 },
  { label: '30 sec', value: 30 },
  { label: '1 min', value: 60 },
  { label: '5 min', value: 300 },
];

export const NAG_INTERVAL_OPTIONS: { label: string; value: number }[] = [
  { label: '30 min', value: 30 },
  { label: '1 hour', value: 60 },
  { label: '2 hours', value: 120 },
  { label: '4 hours', value: 240 },
];

export interface TaskStepDraft {
  id: string;
  text: string;
  waitMinutes: number;
}

export interface TaskDraft {
  title: string;
  notes: string;
  dueAt: string | null;
  priority: Priority;
  category: Category;
  recurrence: RecurrenceRule;
  remindBeforeMinutes: number;
  keepAlerting: boolean;
  steps: TaskStepDraft[];
  checklist: { id: string; text: string; done: boolean }[];
  vaultItemId: string | null;
}

export interface VaultItemDraft {
  title: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  linkedTaskId: string | null;
}

export interface VaultSnapshot {
  version: 1;
  exportedAt: string;
  tasks: Task[];
  checklistItems: ChecklistItem[];
  vaultItems: VaultItem[];
  settings: Settings;
}

export const PRIORITY_LABELS: Record<Priority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const PRIORITY_RANK: Record<Priority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export const CATEGORY_LABELS: Record<Category, string> = {
  bills: 'Bills & Finance',
  birthdays: 'Birthdays & Anniversaries',
  personal: 'Personal',
  checklists: 'Checklists',
  vault: 'Vault',
};

export const CATEGORY_SHORT_LABELS: Record<Category, string> = {
  bills: 'Bills',
  birthdays: 'Dates',
  personal: 'Personal',
  checklists: 'Checklists',
  vault: 'Vault',
};

export const REMIND_BEFORE_OPTIONS: { label: string; value: number }[] = [
  { label: 'At due time', value: 0 },
  { label: '15 min early', value: 15 },
  { label: '1 hour early', value: 60 },
  { label: '2 hours early', value: 120 },
  { label: '1 day early', value: 1440 },
  { label: '3 days early', value: 4320 },
];

export const ALL_PRIORITIES: Priority[] = ['high', 'medium', 'low'];

export const ALL_CATEGORIES: Category[] = [
  'bills',
  'birthdays',
  'personal',
  'checklists',
  'vault',
];
