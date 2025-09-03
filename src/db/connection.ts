import Database from 'better-sqlite3';

let db: Database.Database;

export function getDb() {
  if (!db) {
    db = new Database('tasks.db');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
  }
  return db;
}

export function closeDb() {
  if (db) {
    db.close();
    // @ts-expect-error reset
    db = undefined;
  }
}

