import * as SQLite from 'expo-sqlite';

import { IS_WEB } from '../platform';

export type TableName = 'tasks' | 'checklist_items' | 'vault_items' | 'settings';

export interface StoredRow {
  id: string;
  ciphertext: string;
}

export interface ChildStoredRow extends StoredRow {
  parentId: string;
}

export interface EncryptedDatabase {
  init(): Promise<void>;
  getAll(table: 'checklist_items'): Promise<ChildStoredRow[]>;
  getAll(table: Exclude<TableName, 'checklist_items'>): Promise<StoredRow[]>;
  put(table: TableName, row: StoredRow | ChildStoredRow): Promise<void>;
  remove(table: TableName, id: string): Promise<void>;
  removeByParent(table: 'checklist_items', parentId: string): Promise<void>;
  replaceAll(rows: {
    tasks: StoredRow[];
    checklist_items: ChildStoredRow[];
    vault_items: StoredRow[];
    settings: StoredRow[];
  }): Promise<void>;
}

/**
 * SQLite schema. Only opaque ids and AES-256-GCM envelopes are stored here.
 * Titles, notes, checklist text, passwords and all settings live inside the
 * encrypted `ciphertext` column.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY NOT NULL,
  ciphertext TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS checklist_items (
  id TEXT PRIMARY KEY NOT NULL,
  task_id TEXT NOT NULL,
  ciphertext TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_checklist_items_task_id ON checklist_items (task_id);
CREATE TABLE IF NOT EXISTS vault_items (
  id TEXT PRIMARY KEY NOT NULL,
  ciphertext TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY NOT NULL,
  ciphertext TEXT NOT NULL
);
PRAGMA secure_delete = ON;
`;

class SQLiteEncryptedDatabase implements EncryptedDatabase {
  private db: SQLite.SQLiteDatabase | null = null;

  private async database(): Promise<SQLite.SQLiteDatabase> {
    if (!this.db) {
      this.db = await SQLite.openDatabaseAsync('horizon.db');
    }
    return this.db;
  }

  async init(): Promise<void> {
    const db = await this.database();
    await db.execAsync(SCHEMA);
  }

  async getAll(table: 'checklist_items'): Promise<ChildStoredRow[]>;
  async getAll(table: Exclude<TableName, 'checklist_items'>): Promise<StoredRow[]>;
  async getAll(table: TableName): Promise<(StoredRow | ChildStoredRow)[]> {
    const db = await this.database();
    if (table === 'checklist_items') {
      return db.getAllAsync<ChildStoredRow>(
        'SELECT id, task_id AS parentId, ciphertext FROM checklist_items ORDER BY task_id, id',
      );
    }
    if (table === 'settings') {
      return db.getAllAsync<StoredRow>('SELECT key AS id, ciphertext FROM settings');
    }
    return db.getAllAsync<StoredRow>(`SELECT id, ciphertext FROM ${table}`);
  }

  async put(table: TableName, row: StoredRow | ChildStoredRow): Promise<void> {
    const db = await this.database();
    if (table === 'checklist_items') {
      const parentId = (row as ChildStoredRow).parentId;
      await db.runAsync(
        `INSERT INTO checklist_items (id, task_id, ciphertext) VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET task_id = excluded.task_id, ciphertext = excluded.ciphertext`,
        row.id,
        parentId,
        row.ciphertext,
      );
      return;
    }
    if (table === 'settings') {
      await db.runAsync(
        `INSERT INTO settings (key, ciphertext) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET ciphertext = excluded.ciphertext`,
        row.id,
        row.ciphertext,
      );
      return;
    }
    await db.runAsync(
      `INSERT INTO ${table} (id, ciphertext) VALUES (?, ?)
       ON CONFLICT(id) DO UPDATE SET ciphertext = excluded.ciphertext`,
      row.id,
      row.ciphertext,
    );
  }

  async remove(table: TableName, id: string): Promise<void> {
    const db = await this.database();
    if (table === 'settings') {
      await db.runAsync('DELETE FROM settings WHERE key = ?', id);
      return;
    }
    await db.runAsync(`DELETE FROM ${table} WHERE id = ?`, id);
  }

  async removeByParent(table: 'checklist_items', parentId: string): Promise<void> {
    const db = await this.database();
    await db.runAsync('DELETE FROM checklist_items WHERE task_id = ?', parentId);
  }

  async replaceAll(rows: {
    tasks: StoredRow[];
    checklist_items: ChildStoredRow[];
    vault_items: StoredRow[];
    settings: StoredRow[];
  }): Promise<void> {
    const db = await this.database();
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.execAsync(
        'DELETE FROM tasks; DELETE FROM checklist_items; DELETE FROM vault_items; DELETE FROM settings;',
      );
      for (const row of rows.tasks) {
        await txn.runAsync('INSERT INTO tasks (id, ciphertext) VALUES (?, ?)', row.id, row.ciphertext);
      }
      for (const row of rows.checklist_items) {
        await txn.runAsync(
          'INSERT INTO checklist_items (id, task_id, ciphertext) VALUES (?, ?, ?)',
          row.id,
          row.parentId,
          row.ciphertext,
        );
      }
      for (const row of rows.vault_items) {
        await txn.runAsync('INSERT INTO vault_items (id, ciphertext) VALUES (?, ?)', row.id, row.ciphertext);
      }
      for (const row of rows.settings) {
        await txn.runAsync('INSERT INTO settings (key, ciphertext) VALUES (?, ?)', row.id, row.ciphertext);
      }
    });
  }
}

/** Browser preview only. Nothing is written to localStorage or IndexedDB. */
class MemoryEncryptedDatabase implements EncryptedDatabase {
  private tables: Record<TableName, Map<string, StoredRow | ChildStoredRow>> = {
    tasks: new Map(),
    checklist_items: new Map(),
    vault_items: new Map(),
    settings: new Map(),
  };

  async init(): Promise<void> {
    // Nothing to create.
  }

  async getAll(table: 'checklist_items'): Promise<ChildStoredRow[]>;
  async getAll(table: Exclude<TableName, 'checklist_items'>): Promise<StoredRow[]>;
  async getAll(table: TableName): Promise<(StoredRow | ChildStoredRow)[]> {
    return Array.from(this.tables[table].values()).map((row) => ({ ...row }));
  }

  async put(table: TableName, row: StoredRow | ChildStoredRow): Promise<void> {
    this.tables[table].set(row.id, { ...row });
  }

  async remove(table: TableName, id: string): Promise<void> {
    this.tables[table].delete(id);
  }

  async removeByParent(_table: 'checklist_items', parentId: string): Promise<void> {
    for (const [id, row] of this.tables.checklist_items) {
      if ((row as ChildStoredRow).parentId === parentId) this.tables.checklist_items.delete(id);
    }
  }

  async replaceAll(rows: {
    tasks: StoredRow[];
    checklist_items: ChildStoredRow[];
    vault_items: StoredRow[];
    settings: StoredRow[];
  }): Promise<void> {
    const next: Record<TableName, Map<string, StoredRow | ChildStoredRow>> = {
      tasks: new Map(rows.tasks.map((row) => [row.id, { ...row }])),
      checklist_items: new Map(rows.checklist_items.map((row) => [row.id, { ...row }])),
      vault_items: new Map(rows.vault_items.map((row) => [row.id, { ...row }])),
      settings: new Map(rows.settings.map((row) => [row.id, { ...row }])),
    };
    this.tables = next;
  }
}

export function createEncryptedDatabase(): EncryptedDatabase {
  return IS_WEB ? new MemoryEncryptedDatabase() : new SQLiteEncryptedDatabase();
}
