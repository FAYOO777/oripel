import { Dexie, type Table } from 'dexie';

export interface Setting {
  key: 'greeting';
  value: string;
}

// Only settings are defined at this stage. Add future tables through migrations.
class StartDatabase extends Dexie {
  settings!: Table<Setting, Setting['key']>;

  constructor() {
    super('fff-start');
    this.version(1).stores({ settings: 'key' });
  }
}

// IndexedDB opens lazily on the first query; importing this module writes no data.
export const db = new StartDatabase();
