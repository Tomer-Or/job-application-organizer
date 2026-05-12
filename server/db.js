import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.resolve(__dirname, '..', 'jobs.db');

let db;
let stmt;

export function initDb() {
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      title            TEXT,
      company          TEXT,
      location         TEXT,
      category         TEXT CHECK(category IN ('Software','Hardware','Product','Other')),
      application_link TEXT,
      status           TEXT NOT NULL DEFAULT 'New' CHECK(status IN ('New','Applied','Closed')),
      date_detected    TEXT NOT NULL DEFAULT (datetime('now')),
      original_message TEXT NOT NULL,
      message_id       TEXT UNIQUE
    );
    CREATE INDEX IF NOT EXISTS idx_jobs_date ON jobs(date_detected DESC);
  `);

  stmt = {
    insert: db.prepare(`
      INSERT OR IGNORE INTO jobs
        (title, company, location, category, application_link, original_message, message_id)
      VALUES
        (@title, @company, @location, @category, @application_link, @original_message, @message_id)
    `),
    list: db.prepare(`SELECT * FROM jobs ORDER BY date_detected DESC, id DESC`),
    get: db.prepare(`SELECT * FROM jobs WHERE id = ?`),
    updateStatus: db.prepare(`UPDATE jobs SET status = ? WHERE id = ?`),
  };

  return db;
}

export function insertJob(row) {
  const result = stmt.insert.run({
    title: row.title ?? null,
    company: row.company ?? null,
    location: row.location ?? null,
    category: row.category ?? null,
    application_link: row.application_link ?? null,
    original_message: row.original_message,
    message_id: row.message_id ?? null,
  });
  return result.changes > 0 ? stmt.get.get(result.lastInsertRowid) : null;
}

export function listJobs() {
  return stmt.list.all();
}

export function getJob(id) {
  return stmt.get.get(id);
}

export function updateStatus(id, status) {
  const info = stmt.updateStatus.run(status, id);
  if (info.changes === 0) return null;
  return stmt.get.get(id);
}
