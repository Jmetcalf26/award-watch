/**
 * Applies pending migrations and prints the resulting schema version.
 * Opening the database migrates it, so this is mostly a explicit way to run
 * that during setup and to confirm the env file is wired correctly.
 */

import { db } from "../lib/db.ts";
import { env } from "../lib/env.ts";

const database = db();
const version = database.prepare("PRAGMA user_version").get() as {
  user_version: number;
};
const tables = database
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
  .all() as { name: string }[];

console.log(`database : ${env().AWARD_WATCH_DB}`);
console.log(`version  : ${version.user_version}`);
console.log(`tables   : ${tables.map((t) => t.name).join(", ")}`);
