/**
 * SQLite access via node:sqlite (built in on Node 22.5+, unflagged on 25).
 *
 * Two processes share this file — the Next server and the poller — so WAL and
 * a busy timeout are not optional. DatabaseSync blocks the event loop, which
 * is fine for a single user provided aggregation stays in SQL and no query
 * scans `snapshots` unbounded.
 *
 * Deliberately not better-sqlite3: that is a native addon whose prebuilds lag
 * new Node ABIs and may not install on Node 25 at all.
 */

import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { env } from "./env.ts";
import { MIGRATIONS } from "./migrations.ts";

let cached: DatabaseSync | undefined;

function applyMigrations(database: DatabaseSync): void {
  const row = database.prepare("PRAGMA user_version").get() as
    | { user_version: number }
    | undefined;
  let version = row?.user_version ?? 0;

  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version];
    if (sql === undefined) {
      break;
    }

    database.exec("BEGIN");
    try {
      database.exec(sql);
      // PRAGMA does not accept bound parameters.
      database.exec(`PRAGMA user_version = ${version + 1}`);
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw new Error(
        `Migration ${version + 1} failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }

    version += 1;
  }
}

export function db(): DatabaseSync {
  if (cached) {
    return cached;
  }

  const path = resolve(env().AWARD_WATCH_DB);
  mkdirSync(dirname(path), { recursive: true });

  const database = new DatabaseSync(path);

  // Order matters: WAL before anything writes, busy_timeout before contention.
  database.exec("PRAGMA journal_mode = WAL");
  database.exec("PRAGMA busy_timeout = 5000");
  database.exec("PRAGMA foreign_keys = ON");
  database.exec("PRAGMA synchronous = NORMAL");

  applyMigrations(database);

  cached = database;
  return cached;
}

/** Runs `fn` inside a transaction, rolling back on throw. */
export function transaction<T>(fn: (database: DatabaseSync) => T): T {
  const database = db();
  database.exec("BEGIN");
  try {
    const result = fn(database);
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

/** Real UTC instant. Never use this for a flight date or a local departure time. */
export function nowIso(): string {
  return new Date().toISOString();
}
