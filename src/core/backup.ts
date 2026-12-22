import type {
  Category,
  ChecklistItem,
  Priority,
  RecurrenceRule,
  RecurrenceType,
  RecurrenceUnit,
  Settings,
  Task,
  TaskStep,
  ThemePreference,
  VaultItem,
  VaultSnapshot,
} from '../types/models';
import { AUTO_LOCK_OPTIONS, DEFAULT_SETTINGS, NAG_INTERVAL_OPTIONS } from '../types/models';
import {
  MAX_LEAD_MINUTES,
  MAX_STEPS,
  MAX_STEP_WAIT_MINUTES,
  defaultLeadMinutes,
} from './taskSchedule';

export const BACKUP_FORMAT = 'horizon.encrypted-backup';
export const BACKUP_VERSION = 1;
export const MIN_BACKUP_PASSPHRASE_LENGTH = 10;
export const MAX_BACKUP_FILE_CHARS = 25_000_000;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  kdf: {
    name: 'PBKDF2-HMAC-SHA256';
    iterations: number;
    salt: string;
  };
  cipher: {
    name: 'AES-256-GCM';
    data: string;
  };
}

export class BackupFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new BackupFormatError(`${label} is not valid.`);
  return value;
}

function requireString(value: unknown, label: string, maxLength = 100_000): string {
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new BackupFormatError(`${label} is not valid.`);
  }
  return value;
}

function requireId(value: unknown, label: string): string {
  const text = requireString(value, label, 128);
  if (text.length === 0) throw new BackupFormatError(`${label} is missing.`);
  return text;
}

function requireIsoOrNull(value: unknown, label: string): string | null {
  if (value === null) return null;
  const text = requireString(value, label, 64);
  if (Number.isNaN(new Date(text).getTime())) {
    throw new BackupFormatError(`${label} is not a valid date.`);
  }
  return text;
}

function requireIso(value: unknown, label: string): string {
  const text = requireString(value, label, 64);
  if (Number.isNaN(new Date(text).getTime())) {
    throw new BackupFormatError(`${label} is not a valid date.`);
  }
  return text;
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

const PRIORITIES: readonly Priority[] = ['high', 'medium', 'low'];
const CATEGORIES: readonly Category[] = ['bills', 'birthdays', 'personal', 'checklists', 'vault'];
const RECURRENCE_TYPES: readonly RecurrenceType[] = [
  'none',
  'daily',
  'weekly',
  'biweekly',
  'monthly',
  'yearly',
  'custom',
];
const RECURRENCE_UNITS: readonly RecurrenceUnit[] = ['days', 'weeks', 'months', 'years'];
const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];

function parseRecurrence(value: unknown): RecurrenceRule {
  const raw = requireRecord(value, 'Repeat rule');
  if (!isOneOf(raw.type, RECURRENCE_TYPES)) {
    throw new BackupFormatError('Repeat rule type is not valid.');
  }
  const rule: RecurrenceRule = { type: raw.type };
  if (rule.type === 'custom') {
    if (
      typeof raw.interval !== 'number' ||
      !Number.isInteger(raw.interval) ||
      raw.interval < 1 ||
      raw.interval > 999 ||
      !isOneOf(raw.unit, RECURRENCE_UNITS)
    ) {
      throw new BackupFormatError('Custom repeat rule is not valid.');
    }
    rule.interval = raw.interval;
    rule.unit = raw.unit;
  }
  if (raw.anchorDay !== undefined) {
    if (
      typeof raw.anchorDay !== 'number' ||
      !Number.isInteger(raw.anchorDay) ||
      raw.anchorDay < 1 ||
      raw.anchorDay > 31
    ) {
      throw new BackupFormatError('Repeat anchor day is not valid.');
    }
    rule.anchorDay = raw.anchorDay;
  }
  if (raw.anchorMonth !== undefined) {
    if (
      typeof raw.anchorMonth !== 'number' ||
      !Number.isInteger(raw.anchorMonth) ||
      raw.anchorMonth < 1 ||
      raw.anchorMonth > 12
    ) {
      throw new BackupFormatError('Repeat anchor month is not valid.');
    }
    rule.anchorMonth = raw.anchorMonth;
  }
  return rule;
}

function parseTaskSteps(value: unknown): TaskStep[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new BackupFormatError('Task steps are not valid.');
  if (value.length > MAX_STEPS) throw new BackupFormatError('Task has too many steps.');
  const ids = new Set<string>();
  return value.map((entry) => {
    const raw = requireRecord(entry, 'Task step');
    const id = requireId(raw.id, 'Task step id');
    if (ids.has(id)) throw new BackupFormatError('Task has duplicate step ids.');
    ids.add(id);
    const text = requireString(raw.text, 'Task step text', 500);
    if (text.trim().length === 0) throw new BackupFormatError('Task step text is missing.');
    if (
      typeof raw.waitMinutes !== 'number' ||
      !Number.isInteger(raw.waitMinutes) ||
      raw.waitMinutes < 0 ||
      raw.waitMinutes > MAX_STEP_WAIT_MINUTES
    ) {
      throw new BackupFormatError('Task step wait is not valid.');
    }
    return {
      id,
      text,
      waitMinutes: raw.waitMinutes,
      completedAt:
        raw.completedAt === undefined
          ? null
          : requireIsoOrNull(raw.completedAt, 'Task step completion date'),
    };
  });
}

function parseTask(value: unknown): Task {
  const raw = requireRecord(value, 'Task');
  if (!isOneOf(raw.priority, PRIORITIES)) throw new BackupFormatError('Task priority is not valid.');
  if (!isOneOf(raw.category, CATEGORIES)) {
    throw new BackupFormatError('Task category is not valid.');
  }
  const vaultItemId =
    raw.vaultItemId === null || raw.vaultItemId === undefined
      ? null
      : requireId(raw.vaultItemId, 'Linked vault item');
  const seriesId =
    raw.seriesId === null || raw.seriesId === undefined ? null : requireId(raw.seriesId, 'Series');
  const steps = parseTaskSteps(raw.steps);

  let remindBeforeMinutes: number;
  if (raw.remindBeforeMinutes === undefined) {
    remindBeforeMinutes = steps.length > 0 ? 0 : defaultLeadMinutes(raw.category);
  } else if (
    typeof raw.remindBeforeMinutes === 'number' &&
    Number.isInteger(raw.remindBeforeMinutes) &&
    raw.remindBeforeMinutes >= 0 &&
    raw.remindBeforeMinutes <= MAX_LEAD_MINUTES
  ) {
    remindBeforeMinutes = raw.remindBeforeMinutes;
  } else {
    throw new BackupFormatError('Task early reminder is not valid.');
  }

  let keepAlerting: boolean;
  if (raw.keepAlerting === undefined) {
    keepAlerting = raw.priority === 'high' || steps.length > 0;
  } else if (typeof raw.keepAlerting === 'boolean') {
    keepAlerting = raw.keepAlerting;
  } else {
    throw new BackupFormatError('Task alert mode is not valid.');
  }

  return {
    id: requireId(raw.id, 'Task id'),
    title: requireString(raw.title, 'Task title', 500),
    notes: requireString(raw.notes ?? '', 'Task notes', 100_000),
    dueAt: requireIsoOrNull(raw.dueAt, 'Task due date'),
    priority: raw.priority,
    category: raw.category,
    recurrence: parseRecurrence(raw.recurrence),
    remindBeforeMinutes,
    keepAlerting: keepAlerting || steps.length > 0,
    steps,
    vaultItemId,
    seriesId,
    createdAt: requireIso(raw.createdAt, 'Task creation date'),
    updatedAt: requireIso(raw.updatedAt, 'Task update date'),
    completedAt: requireIsoOrNull(raw.completedAt, 'Task completion date'),
    snoozedUntil: requireIsoOrNull(raw.snoozedUntil, 'Task snooze date'),
  };
}

function parseChecklistItem(value: unknown): ChecklistItem {
  const raw = requireRecord(value, 'Checklist item');
  if (typeof raw.done !== 'boolean') throw new BackupFormatError('Checklist done flag is not valid.');
  if (
    typeof raw.position !== 'number' ||
    !Number.isInteger(raw.position) ||
    raw.position < 0 ||
    raw.position > 100_000
  ) {
    throw new BackupFormatError('Checklist position is not valid.');
  }
  return {
    id: requireId(raw.id, 'Checklist item id'),
    taskId: requireId(raw.taskId, 'Checklist task id'),
    text: requireString(raw.text, 'Checklist text', 2_000),
    done: raw.done,
    position: raw.position,
    createdAt: requireIso(raw.createdAt, 'Checklist creation date'),
    updatedAt: requireIso(raw.updatedAt, 'Checklist update date'),
  };
}

function parseVaultItem(value: unknown): VaultItem {
  const raw = requireRecord(value, 'Vault item');
  const linkedTaskId =
    raw.linkedTaskId === null || raw.linkedTaskId === undefined
      ? null
      : requireId(raw.linkedTaskId, 'Linked task');
  return {
    id: requireId(raw.id, 'Vault item id'),
    title: requireString(raw.title, 'Vault item title', 500),
    username: requireString(raw.username ?? '', 'Vault username', 1_000),
    password: requireString(raw.password ?? '', 'Vault password', 5_000),
    url: requireString(raw.url ?? '', 'Vault URL', 4_000),
    notes: requireString(raw.notes ?? '', 'Vault notes', 100_000),
    linkedTaskId,
    createdAt: requireIso(raw.createdAt, 'Vault creation date'),
    updatedAt: requireIso(raw.updatedAt, 'Vault update date'),
  };
}

/** Merge stored settings over defaults and drop unknown or malformed values. */
export function sanitizeSettings(value: unknown): Settings {
  const raw = isRecord(value) ? value : {};
  const autoLockValues = AUTO_LOCK_OPTIONS.map((option) => option.value);
  const nagValues = NAG_INTERVAL_OPTIONS.map((option) => option.value);
  return {
    autoLockSeconds:
      typeof raw.autoLockSeconds === 'number' && autoLockValues.includes(raw.autoLockSeconds)
        ? raw.autoLockSeconds
        : DEFAULT_SETTINGS.autoLockSeconds,
    nagIntervalMinutes:
      typeof raw.nagIntervalMinutes === 'number' && nagValues.includes(raw.nagIntervalMinutes)
        ? raw.nagIntervalMinutes
        : DEFAULT_SETTINGS.nagIntervalMinutes,
    biometricEnabled:
      typeof raw.biometricEnabled === 'boolean'
        ? raw.biometricEnabled
        : DEFAULT_SETTINGS.biometricEnabled,
    notificationsEnabled:
      typeof raw.notificationsEnabled === 'boolean'
        ? raw.notificationsEnabled
        : DEFAULT_SETTINGS.notificationsEnabled,
    theme: isOneOf(raw.theme, THEMES) ? raw.theme : DEFAULT_SETTINGS.theme,
  };
}

const MAX_ITEMS = 20_000;

/** Validate a decrypted backup snapshot. Throws BackupFormatError on any problem. */
export function validateSnapshot(value: unknown): VaultSnapshot {
  const raw = requireRecord(value, 'Backup data');
  if (raw.version !== 1) throw new BackupFormatError('Backup version is not supported.');
  if (!Array.isArray(raw.tasks) || !Array.isArray(raw.checklistItems) || !Array.isArray(raw.vaultItems)) {
    throw new BackupFormatError('Backup data is missing lists.');
  }
  if (
    raw.tasks.length > MAX_ITEMS ||
    raw.checklistItems.length > MAX_ITEMS ||
    raw.vaultItems.length > MAX_ITEMS
  ) {
    throw new BackupFormatError('Backup contains too many items.');
  }

  const tasks = raw.tasks.map(parseTask);
  const checklistItems = raw.checklistItems.map(parseChecklistItem);
  const vaultItems = raw.vaultItems.map(parseVaultItem);

  const ids = new Set<string>();
  for (const task of tasks) {
    if (ids.has(`t:${task.id}`)) throw new BackupFormatError('Backup contains duplicate task ids.');
    ids.add(`t:${task.id}`);
  }
  for (const item of checklistItems) {
    if (ids.has(`c:${item.id}`)) throw new BackupFormatError('Backup contains duplicate checklist ids.');
    ids.add(`c:${item.id}`);
  }
  for (const item of vaultItems) {
    if (ids.has(`v:${item.id}`)) throw new BackupFormatError('Backup contains duplicate vault ids.');
    ids.add(`v:${item.id}`);
  }

  const taskIds = new Set(tasks.map((task) => task.id));
  const vaultIds = new Set(vaultItems.map((item) => item.id));

  // Drop dangling references so a restored vault always has a clean link graph.
  for (const item of checklistItems) {
    if (!taskIds.has(item.taskId)) {
      throw new BackupFormatError('A checklist item refers to a missing task.');
    }
  }
  for (const task of tasks) {
    if (task.vaultItemId !== null && !vaultIds.has(task.vaultItemId)) task.vaultItemId = null;
  }
  for (const item of vaultItems) {
    if (item.linkedTaskId !== null && !taskIds.has(item.linkedTaskId)) item.linkedTaskId = null;
  }

  const exportedAt =
    typeof raw.exportedAt === 'string' && !Number.isNaN(new Date(raw.exportedAt).getTime())
      ? raw.exportedAt
      : new Date().toISOString();

  return {
    version: 1,
    exportedAt,
    tasks,
    checklistItems,
    vaultItems,
    settings: sanitizeSettings(raw.settings),
  };
}

export function buildBackupFile(input: {
  iterations: number;
  salt: string;
  data: string;
}): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    kdf: {
      name: 'PBKDF2-HMAC-SHA256',
      iterations: input.iterations,
      salt: input.salt,
    },
    cipher: {
      name: 'AES-256-GCM',
      data: input.data,
    },
  };
}

/** Parse and validate the outer envelope of a backup file. */
export function parseBackupFile(text: string): BackupFile {
  if (text.length === 0 || text.length > MAX_BACKUP_FILE_CHARS) {
    throw new BackupFormatError('This backup file is empty or too large.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupFormatError('This is not a Horizon backup file.');
  }
  const file = requireRecord(raw, 'Backup file');
  if (file.format !== BACKUP_FORMAT || file.version !== BACKUP_VERSION) {
    throw new BackupFormatError('This is not a supported Horizon backup file.');
  }
  const kdf = requireRecord(file.kdf, 'Backup key settings');
  const cipher = requireRecord(file.cipher, 'Backup cipher settings');
  if (kdf.name !== 'PBKDF2-HMAC-SHA256' || cipher.name !== 'AES-256-GCM') {
    throw new BackupFormatError('This backup uses unsupported encryption.');
  }
  if (
    typeof kdf.iterations !== 'number' ||
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < 100_000 ||
    kdf.iterations > 2_000_000
  ) {
    throw new BackupFormatError('Backup key settings are not safe.');
  }
  if (typeof kdf.salt !== 'string' || !/^[A-Za-z0-9+/]{16,88}={0,2}$/.test(kdf.salt)) {
    throw new BackupFormatError('Backup salt is not valid.');
  }
  if (
    typeof cipher.data !== 'string' ||
    cipher.data.length < 40 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(cipher.data)
  ) {
    throw new BackupFormatError('Backup data is not valid.');
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    kdf: { name: 'PBKDF2-HMAC-SHA256', iterations: kdf.iterations, salt: kdf.salt },
    cipher: { name: 'AES-256-GCM', data: cipher.data },
  };
}
