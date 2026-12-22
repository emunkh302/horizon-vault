/**
 * Web preview database. Expo SQLite's web build needs a WASM worker that the
 * native app never uses, so the browser preview gets its own in-memory store.
 * Nothing is written to localStorage, IndexedDB, cookies, or the network.
 * Refreshing the page clears all preview data.
 */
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
    this.tables = {
      tasks: new Map(rows.tasks.map((row) => [row.id, { ...row }])),
      checklist_items: new Map(rows.checklist_items.map((row) => [row.id, { ...row }])),
      vault_items: new Map(rows.vault_items.map((row) => [row.id, { ...row }])),
      settings: new Map(rows.settings.map((row) => [row.id, { ...row }])),
    };
  }
}

// One preview database per page load: items survive lock/unlock and are
// erased only when the page is refreshed.
const memoryDatabase = new MemoryEncryptedDatabase();

export function createEncryptedDatabase(): EncryptedDatabase {
  return memoryDatabase;
}
