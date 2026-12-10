import "server-only";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * SQLite holds only what Google Calendar can't: the OAuth tokens, passkeys,
 * API tokens, the app's configuration and the inbox. School data itself lives in the calendar.
 * Node's built-in `node:sqlite` keeps the image free of native modules, which
 * matters for the arm64 build.
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS kv (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  email         TEXT NOT NULL,
  name          TEXT,
  refresh_token TEXT,
  access_token  TEXT,
  expiry        INTEGER,
  invalid       INTEGER NOT NULL DEFAULT 0,
  updated_at    TEXT NOT NULL
);
-- WebAuthn credentials of the owner: another way in, next to Google sign-in.
CREATE TABLE IF NOT EXISTS passkeys (
  id           TEXT PRIMARY KEY,
  public_key   BLOB NOT NULL,
  counter      INTEGER NOT NULL DEFAULT 0,
  transports   TEXT,
  name         TEXT NOT NULL,
  device_type  TEXT,
  backed_up    INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  last_used_at TEXT
);
-- Bearer tokens for /api/*, made in Impostazioni. Only a hash of each is kept.
CREATE TABLE IF NOT EXISTS api_tokens (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  scopes       TEXT NOT NULL, -- JSON array of ApiScope
  hash         TEXT NOT NULL UNIQUE, -- sha256 hex of the token
  hint         TEXT NOT NULL, -- last 4 characters, to recognise it
  created_at   TEXT NOT NULL,
  last_used_at TEXT
);
CREATE TABLE IF NOT EXISTS inbox (
  id          TEXT PRIMARY KEY,
  token       TEXT NOT NULL UNIQUE,
  title       TEXT NOT NULL,
  subject     TEXT,
  due         TEXT,
  notes       TEXT,
  hours       REAL,
  created_at  TEXT NOT NULL,
  -- Once organised the row only points at the task in the calendar, so the
  -- organise link keeps working for planning sessions; it is purged later.
  event_id    TEXT,
  task_id     TEXT,
  organized_at TEXT
);
`;

declare global {
  var __campanellaDb: DatabaseSync | undefined;
}

export function db(): DatabaseSync {
  if (!globalThis.__campanellaDb) {
    const path = process.env.DATABASE_PATH || "./data/campanella.db";
    mkdirSync(/* turbopackIgnore: true */ dirname(path), { recursive: true });
    const conn = new DatabaseSync(/* turbopackIgnore: true */ path);
    conn.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    conn.exec(SCHEMA);
    // Organised inbox items older than 30 days have done their job.
    conn
      .prepare("DELETE FROM inbox WHERE organized_at IS NOT NULL AND organized_at < ?")
      .run(new Date(Date.now() - 30 * 86400000).toISOString());
    globalThis.__campanellaDb = conn;
  }
  return globalThis.__campanellaDb;
}

export function kvGet<T>(key: string): T | null {
  const row = db().prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export function kvSet(key: string, value: unknown): void {
  db()
    .prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, JSON.stringify(value));
}

export function kvDelete(key: string): void {
  db().prepare("DELETE FROM kv WHERE key = ?").run(key);
}

/**
 * A consistent copy of the whole database, safe to take while the app runs
 * (`VACUUM INTO` writes a compacted snapshot, WAL included).
 */
export function backupBytes(): Buffer {
  const path = join(/* turbopackIgnore: true */ tmpdir(), `campanella-backup-${randomBytes(8).toString("hex")}.db`);
  try {
    db().prepare("VACUUM INTO ?").run(path);
    return readFileSync(/* turbopackIgnore: true */ path);
  } finally {
    rmSync(/* turbopackIgnore: true */ path, { force: true });
  }
}
