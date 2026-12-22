import { describe, expect, test } from 'bun:test';

import {
  BACKUP_FORMAT,
  BackupFormatError,
  buildBackupFile,
  parseBackupFile,
  sanitizeSettings,
  validateSnapshot,
} from '../backup';
import { base64ToBytes, bytesToBase64 } from '../encoding';
import { DEFAULT_SETTINGS, type VaultSnapshot } from '../../types/models';

const STAMP = '2026-06-01T08:00:00.000Z';
const SALT = bytesToBase64(Uint8Array.from({ length: 16 }, (_, index) => index + 1));
const DATA = bytesToBase64(Uint8Array.from({ length: 64 }, (_, index) => (index * 7) % 256));

function makeSnapshot(): VaultSnapshot {
  return {
    version: 1,
    exportedAt: STAMP,
    tasks: [
      {
        id: 'task-1',
        title: 'Pay credit card',
        notes: 'Ending 4242',
        dueAt: '2026-06-15T09:00:00.000Z',
        priority: 'high',
        category: 'bills',
        recurrence: { type: 'monthly', anchorDay: 15 },
        remindBeforeMinutes: 4320,
        keepAlerting: true,
        steps: [],
        vaultItemId: 'vault-1',
        seriesId: 'task-1',
        createdAt: STAMP,
        updatedAt: STAMP,
        completedAt: null,
        snoozedUntil: null,
      },
    ],
    checklistItems: [
      {
        id: 'check-1',
        taskId: 'task-1',
        text: 'Credit Card A',
        done: false,
        position: 0,
        createdAt: STAMP,
        updatedAt: STAMP,
      },
    ],
    vaultItems: [
      {
        id: 'vault-1',
        title: 'Card',
        username: 'me@example.com',
        password: 'correct horse battery staple',
        url: 'https://example.com',
        notes: '',
        linkedTaskId: 'task-1',
        createdAt: STAMP,
        updatedAt: STAMP,
      },
    ],
    settings: { ...DEFAULT_SETTINGS },
  };
}

describe('backup file envelope', () => {
  test('builds and parses the outer encrypted envelope', () => {
    const file = buildBackupFile({ iterations: 310_000, salt: SALT, data: DATA });
    expect(file.format).toBe(BACKUP_FORMAT);
    expect(file.version).toBe(1);
    const parsed = parseBackupFile(JSON.stringify(file));
    expect(parsed).toEqual(file);
  });

  test('rejects wrong formats, weak KDF settings, and malformed data', () => {
    const valid = buildBackupFile({ iterations: 310_000, salt: SALT, data: DATA });
    expect(() => parseBackupFile('not json')).toThrow(BackupFormatError);
    expect(() => parseBackupFile('')).toThrow(BackupFormatError);
    expect(() => parseBackupFile(JSON.stringify({ ...valid, format: 'other' }))).toThrow(BackupFormatError);
    expect(() => parseBackupFile(JSON.stringify({ ...valid, version: 2 }))).toThrow(BackupFormatError);
    expect(() =>
      parseBackupFile(JSON.stringify({ ...valid, kdf: { ...valid.kdf, iterations: 1000 } })),
    ).toThrow(BackupFormatError);
    expect(() =>
      parseBackupFile(JSON.stringify({ ...valid, kdf: { ...valid.kdf, name: 'scrypt' } })),
    ).toThrow(BackupFormatError);
    expect(() => parseBackupFile(JSON.stringify({ ...valid, cipher: { name: 'AES-256-GCM', data: 'abc' } }))).toThrow(
      BackupFormatError,
    );
    expect(() =>
      parseBackupFile(JSON.stringify({ ...valid, kdf: { ...valid.kdf, name: 'PBKDF2-HMAC-SHA256', iterations: 310_000, salt: 'short' } })),
    ).toThrow(BackupFormatError);
  });

  test('base64 salt decodes to the original bytes', () => {
    expect(Array.from(base64ToBytes(SALT))).toEqual(Array.from({ length: 16 }, (_, index) => index + 1));
  });
});

describe('backup snapshot validation', () => {
  test('accepts a complete snapshot', () => {
    const snapshot = makeSnapshot();
    expect(validateSnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot);
  });

  test('rejects malformed lists and records', () => {
    const snapshot = makeSnapshot();
    expect(() => validateSnapshot({ ...snapshot, version: 2 })).toThrow(BackupFormatError);
    expect(() => validateSnapshot({ ...snapshot, tasks: 'nope' })).toThrow(BackupFormatError);
    expect(() =>
      validateSnapshot({ ...snapshot, tasks: [{ ...snapshot.tasks[0], priority: 'urgent' }] }),
    ).toThrow(BackupFormatError);
    expect(() =>
      validateSnapshot({ ...snapshot, tasks: [{ ...snapshot.tasks[0], dueAt: 'not a date' }] }),
    ).toThrow(BackupFormatError);
    expect(() =>
      validateSnapshot({ ...snapshot, tasks: [{ ...snapshot.tasks[0], recurrence: { type: 'custom', interval: 0, unit: 'days' } }] }),
    ).toThrow(BackupFormatError);
    expect(() =>
      validateSnapshot({ ...snapshot, checklistItems: [{ ...snapshot.checklistItems[0], done: 'yes' }] }),
    ).toThrow(BackupFormatError);
    expect(() =>
      validateSnapshot({ ...snapshot, vaultItems: [{ ...snapshot.vaultItems[0], password: 42 }] }),
    ).toThrow(BackupFormatError);
  });

  test('rejects duplicate ids and orphan checklist items', () => {
    const snapshot = makeSnapshot();
    expect(() => validateSnapshot({ ...snapshot, tasks: [...snapshot.tasks, snapshot.tasks[0]] })).toThrow(
      BackupFormatError,
    );
    expect(() =>
      validateSnapshot({
        ...snapshot,
        checklistItems: [{ ...snapshot.checklistItems[0], taskId: 'missing' }],
      }),
    ).toThrow(BackupFormatError);
  });

  test('drops dangling vault references but keeps valid links', () => {
    const snapshot = makeSnapshot();
    snapshot.tasks[0]!.vaultItemId = 'missing-vault';
    snapshot.vaultItems[0]!.linkedTaskId = 'missing-task';
    const result = validateSnapshot(snapshot);
    expect(result.tasks[0]!.vaultItemId).toBeNull();
    expect(result.vaultItems[0]!.linkedTaskId).toBeNull();
  });

  test('fills new alert fields for older backups', () => {
    const snapshot = JSON.parse(JSON.stringify(makeSnapshot())) as { tasks: Record<string, unknown>[] };
    delete snapshot.tasks[0]!.remindBeforeMinutes;
    delete snapshot.tasks[0]!.keepAlerting;
    delete snapshot.tasks[0]!.steps;
    const result = validateSnapshot(snapshot);
    expect(result.tasks[0]).toMatchObject({
      remindBeforeMinutes: 4320,
      keepAlerting: true,
      steps: [],
    });
  });

  test('accepts routine steps and rejects invalid step data', () => {
    const snapshot = makeSnapshot();
    snapshot.tasks[0]!.steps = [
      { id: 'step-1', text: 'Take dose 1', waitMinutes: 15, completedAt: null },
      { id: 'step-2', text: 'Take dose 2', waitMinutes: 0, completedAt: STAMP },
    ];
    expect(validateSnapshot(JSON.parse(JSON.stringify(snapshot))).tasks[0]!.steps).toHaveLength(2);

    const badWait = JSON.parse(JSON.stringify(snapshot));
    badWait.tasks[0].steps[0].waitMinutes = -1;
    expect(() => validateSnapshot(badWait)).toThrow(BackupFormatError);

    const duplicate = JSON.parse(JSON.stringify(snapshot));
    duplicate.tasks[0].steps[1].id = 'step-1';
    expect(() => validateSnapshot(duplicate)).toThrow(BackupFormatError);
  });

  test('accepts every supported recurrence type and custom interval', () => {
    const snapshot = makeSnapshot();
    for (const recurrence of [
      { type: 'none' },
      { type: 'daily' },
      { type: 'weekly' },
      { type: 'biweekly' },
      { type: 'monthly', anchorDay: 31 },
      { type: 'yearly', anchorDay: 29, anchorMonth: 2 },
      { type: 'custom', interval: 3, unit: 'months', anchorDay: 31 },
    ]) {
      snapshot.tasks[0]!.recurrence = recurrence as VaultSnapshot['tasks'][number]['recurrence'];
      expect(validateSnapshot(snapshot).tasks[0]!.recurrence.type as string).toBe(recurrence.type);
    }
  });
});

describe('settings sanitization', () => {
  test('keeps valid values and falls back for invalid ones', () => {
    expect(
      sanitizeSettings({
        autoLockSeconds: 60,
        nagIntervalMinutes: 30,
        biometricEnabled: false,
        notificationsEnabled: false,
        theme: 'dark',
      }),
    ).toEqual({
      autoLockSeconds: 60,
      nagIntervalMinutes: 30,
      biometricEnabled: false,
      notificationsEnabled: false,
      theme: 'dark',
    });

    expect(
      sanitizeSettings({
        autoLockSeconds: 12,
        nagIntervalMinutes: -5,
        biometricEnabled: 'yes',
        notificationsEnabled: 1,
        theme: 'neon',
      }),
    ).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});
