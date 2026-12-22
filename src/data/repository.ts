import type {
  ChecklistItem,
  Settings,
  Task,
  VaultItem,
  VaultSnapshot,
} from '../types/models';
import { DEFAULT_SETTINGS } from '../types/models';
import { sanitizeSettings } from '../core/backup';
import { normalizeTask } from '../core/taskSchedule';
import {
  type ChildStoredRow,
  type EncryptedDatabase,
  type EncryptedDatabase as Database,
  type StoredRow,
  type TableName,
} from './database';
import { type EncryptedEnvelope, decryptJson, encryptJson, parseEnvelope } from '../security/crypto';

const SETTINGS_ROW_ID = 'app';

const aad = {
  task: (id: string) => `horizon:v1:task:${id}`,
  checklist: (taskId: string, id: string) => `horizon:v1:checklist:${taskId}:${id}`,
  vault: (id: string) => `horizon:v1:vault:${id}`,
  settings: `horizon:v1:settings:${SETTINGS_ROW_ID}`,
};

export interface LoadedVault {
  tasks: Task[];
  checklistItems: ChecklistItem[];
  vaultItems: VaultItem[];
  settings: Settings;
}

export class VaultRepository {
  private db: Database;
  private keyHex: string;

  constructor(db: EncryptedDatabase, keyHex: string) {
    this.db = db;
    this.keyHex = keyHex;
  }

  private async encrypt(value: unknown, context: string): Promise<string> {
    const envelope = await encryptJson(value, this.keyHex, context);
    return JSON.stringify(envelope);
  }

  private async decrypt<T>(ciphertext: string, context: string): Promise<T> {
    const envelope: EncryptedEnvelope = parseEnvelope(ciphertext);
    return decryptJson<T>(envelope, this.keyHex, context);
  }

  private async encodeTask(task: Task): Promise<StoredRow> {
    return { id: task.id, ciphertext: await this.encrypt(task, aad.task(task.id)) };
  }

  private async encodeChecklistItem(item: ChecklistItem): Promise<ChildStoredRow> {
    return {
      id: item.id,
      parentId: item.taskId,
      ciphertext: await this.encrypt(item, aad.checklist(item.taskId, item.id)),
    };
  }

  private async encodeVaultItem(item: VaultItem): Promise<StoredRow> {
    return { id: item.id, ciphertext: await this.encrypt(item, aad.vault(item.id)) };
  }

  private async encodeSettings(settings: Settings): Promise<StoredRow> {
    return {
      id: SETTINGS_ROW_ID,
      ciphertext: await this.encrypt(settings, aad.settings),
    };
  }

  async loadAll(): Promise<LoadedVault> {
    const [taskRows, checklistRows, vaultRows, settingRows] = await Promise.all([
      this.db.getAll('tasks'),
      this.db.getAll('checklist_items'),
      this.db.getAll('vault_items'),
      this.db.getAll('settings'),
    ]);

    const tasks: Task[] = [];
    for (const row of taskRows) {
      tasks.push(normalizeTask(await this.decrypt<Task>(row.ciphertext, aad.task(row.id))));
    }

    const checklistItems: ChecklistItem[] = [];
    for (const row of checklistRows) {
      checklistItems.push(
        await this.decrypt<ChecklistItem>(
          row.ciphertext,
          aad.checklist(row.parentId, row.id),
        ),
      );
    }

    const vaultItems: VaultItem[] = [];
    for (const row of vaultRows) {
      vaultItems.push(await this.decrypt<VaultItem>(row.ciphertext, aad.vault(row.id)));
    }

    let settings: Settings = { ...DEFAULT_SETTINGS };
    const settingsRow = settingRows.find((row) => row.id === SETTINGS_ROW_ID);
    if (settingsRow) {
      settings = sanitizeSettings(await this.decrypt<unknown>(settingsRow.ciphertext, aad.settings));
    }

    return { tasks, checklistItems, vaultItems, settings };
  }

  async saveTask(task: Task): Promise<void> {
    await this.db.put('tasks', await this.encodeTask(task));
  }

  async replaceChecklist(taskId: string, items: ChecklistItem[]): Promise<void> {
    await this.db.removeByParent('checklist_items', taskId);
    for (const item of items) {
      await this.db.put('checklist_items', await this.encodeChecklistItem(item));
    }
  }

  async saveChecklistItem(item: ChecklistItem): Promise<void> {
    await this.db.put('checklist_items', await this.encodeChecklistItem(item));
  }

  async saveVaultItem(item: VaultItem): Promise<void> {
    await this.db.put('vault_items', await this.encodeVaultItem(item));
  }

  async saveSettings(settings: Settings): Promise<void> {
    await this.db.put('settings', await this.encodeSettings(settings));
  }

  async deleteTask(task: Task): Promise<void> {
    await this.db.remove('tasks', task.id);
    await this.db.removeByParent('checklist_items', task.id);
  }

  async deleteVaultItem(id: string): Promise<void> {
    await this.db.remove('vault_items', id);
  }

  /** Replace all encrypted data in one transaction. Used only by backup restore. */
  async replaceAll(snapshot: LoadedVault): Promise<void> {
    const taskRows = await Promise.all(snapshot.tasks.map((task) => this.encodeTask(task)));
    const checklistRows = await Promise.all(
      snapshot.checklistItems.map((item) => this.encodeChecklistItem(item)),
    );
    const vaultRows = await Promise.all(snapshot.vaultItems.map((item) => this.encodeVaultItem(item)));
    const settingsRows = [await this.encodeSettings(snapshot.settings)];

    await this.db.replaceAll({
      tasks: taskRows,
      checklist_items: checklistRows,
      vault_items: vaultRows,
      settings: settingsRows,
    });
  }
}

export function rowsToTableCounts(rows: Partial<Record<TableName, unknown[]>>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [table, items] of Object.entries(rows)) {
    counts[table] = items?.length ?? 0;
  }
  return counts;
}

export type { VaultSnapshot };
