/**
 * Every SQL statement lives here. No ORM — the surface is small enough that
 * hand-written statements are clearer, and aggregation stays in SQL so a
 * Server Component never scans `snapshots` unbounded.
 */

import { db, nowIso } from "./db.ts";

export interface WatchRow {
  id: number;
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  cabin: string;
  passengers: number;
  max_stops: number | null;
  depart_after: string | null;
  depart_before: string | null;
  arrive_after: string | null;
  arrive_before: string | null;
  sources: string | null;
  carriers: string | null;
  max_pages: number;
  alert_on_new: number;
  alert_drop_pct: number;
  alert_threshold_miles: number | null;
  alert_cooldown_minutes: number;
  poll_interval_minutes: number;
  enabled: number;
  created_at: string;
  last_polled_at: string | null;
  consecutive_errors: number;
  last_error: string | null;
}

export type WatchInput = Omit<
  WatchRow,
  "id" | "created_at" | "last_polled_at" | "consecutive_errors" | "last_error"
>;

export function listWatches(): WatchRow[] {
  return db()
    .prepare("SELECT * FROM watches ORDER BY enabled DESC, name")
    .all() as unknown as WatchRow[];
}

export function getWatch(id: number): WatchRow | undefined {
  return db().prepare("SELECT * FROM watches WHERE id = ?").get(id) as
    | WatchRow
    | undefined;
}

export function insertWatch(input: WatchInput): number {
  const result = db()
    .prepare(
      `INSERT INTO watches (
         name, origin, destination, start_date, end_date, cabin, passengers,
         max_stops, depart_after, depart_before, arrive_after, arrive_before,
         sources, carriers, max_pages, alert_on_new, alert_drop_pct,
         alert_threshold_miles, alert_cooldown_minutes, poll_interval_minutes,
         enabled, created_at
       ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      input.name,
      input.origin,
      input.destination,
      input.start_date,
      input.end_date,
      input.cabin,
      input.passengers,
      input.max_stops,
      input.depart_after,
      input.depart_before,
      input.arrive_after,
      input.arrive_before,
      input.sources,
      input.carriers,
      input.max_pages,
      input.alert_on_new,
      input.alert_drop_pct,
      input.alert_threshold_miles,
      input.alert_cooldown_minutes,
      input.poll_interval_minutes,
      input.enabled,
      nowIso()
    );

  return Number(result.lastInsertRowid);
}

export function deleteWatch(id: number): void {
  db().prepare("DELETE FROM watches WHERE id = ?").run(id);
}

export function setWatchEnabled(id: number, enabled: boolean): void {
  db()
    .prepare("UPDATE watches SET enabled = ? WHERE id = ?")
    .run(enabled ? 1 : 0, id);
}

/** Watches whose poll interval has elapsed, staleest first. */
export function dueWatches(now: Date = new Date()): WatchRow[] {
  return (db()
    .prepare("SELECT * FROM watches WHERE enabled = 1")
    .all() as unknown as WatchRow[])
    .filter((watch) => {
      if (!watch.last_polled_at) return true;
      const elapsed = now.getTime() - Date.parse(watch.last_polled_at);
      return elapsed >= watch.poll_interval_minutes * 60_000;
    })
    .sort((a, b) => (a.last_polled_at ?? "").localeCompare(b.last_polled_at ?? ""));
}

// ------------------------------------------------------------------ polls

export function startPoll(watchId: number): number {
  const result = db()
    .prepare(
      "INSERT INTO polls (watch_id, started_at, status) VALUES (?, ?, 'running')"
    )
    .run(watchId, nowIso());
  return Number(result.lastInsertRowid);
}

export function finishPoll(
  pollId: number,
  fields: {
    status: "ok" | "error" | "skipped_quota";
    apiCalls?: number;
    scanned?: number;
    matches?: number;
    error?: string;
  }
): void {
  db()
    .prepare(
      `UPDATE polls SET finished_at = ?, status = ?, api_calls = ?,
         scanned = ?, matches = ?, error = ? WHERE id = ?`
    )
    .run(
      nowIso(),
      fields.status,
      fields.apiCalls ?? 0,
      fields.scanned ?? 0,
      fields.matches ?? 0,
      fields.error ?? null,
      pollId
    );
}

export function recordWatchOutcome(
  watchId: number,
  error: string | undefined
): void {
  if (error) {
    db()
      .prepare(
        `UPDATE watches SET last_polled_at = ?, consecutive_errors = consecutive_errors + 1,
           last_error = ? WHERE id = ?`
      )
      .run(nowIso(), error, watchId);
  } else {
    db()
      .prepare(
        `UPDATE watches SET last_polled_at = ?, consecutive_errors = 0,
           last_error = NULL WHERE id = ?`
      )
      .run(nowIso(), watchId);
  }
}

/** API calls charged to scheduled polling since UTC midnight. */
export function apiCallsToday(now: Date = new Date()): number {
  const midnight = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  ).toISOString();

  const row = db()
    .prepare(
      "SELECT COALESCE(SUM(api_calls), 0) AS total FROM polls WHERE started_at >= ?"
    )
    .get(midnight) as { total: number };

  return row.total;
}

export interface DailyUsage {
  day: string;
  calls: number;
}

export function usageByDay(days = 7): DailyUsage[] {
  return db()
    .prepare(
      `SELECT substr(started_at, 1, 10) AS day, SUM(api_calls) AS calls
       FROM polls GROUP BY day ORDER BY day DESC LIMIT ?`
    )
    .all(days) as unknown as DailyUsage[];
}

// ------------------------------------------------------------ offer state

export interface OfferStateRow {
  watch_id: number;
  offer_key: string;
  first_seen_at: string;
  last_seen_at: string;
  last_miles: number;
  best_miles: number;
  last_seats: number;
  present: number;
  notified_new_at: string | null;
  notified_miles: number | null;
  notified_at: string | null;
}

export function offerStates(watchId: number): Map<string, OfferStateRow> {
  const rows = db()
    .prepare("SELECT * FROM offer_state WHERE watch_id = ?")
    .all(watchId) as unknown as OfferStateRow[];
  return new Map(rows.map((row) => [row.offer_key, row]));
}

export interface WatchStateRow {
  watch_id: number;
  best_miles: number | null;
  best_offer_key: string | null;
  best_ever_miles: number | null;
  threshold_latched: number;
  last_alert_at: string | null;
}

export function watchState(watchId: number): WatchStateRow | undefined {
  return db()
    .prepare("SELECT * FROM watch_state WHERE watch_id = ?")
    .get(watchId) as WatchStateRow | undefined;
}

// -------------------------------------------------------------- snapshots

export interface SnapshotPoint {
  observed_at: string;
  miles: number | null;
}

/** Cheapest observed price over time, for the history chart. */
export function priceHistory(watchId: number, limit = 500): SnapshotPoint[] {
  return db()
    .prepare(
      `SELECT observed_at, MIN(miles) AS miles
       FROM snapshots
       WHERE watch_id = ? AND miles IS NOT NULL
       GROUP BY observed_at
       ORDER BY observed_at DESC
       LIMIT ?`
    )
    .all(watchId, limit)
    .reverse() as unknown as SnapshotPoint[];
}

export interface CurrentOffer {
  offer_key: string;
  last_miles: number;
  last_seats: number;
  best_miles: number;
  last_seen_at: string;
}

export function currentOffers(watchId: number, limit = 25): CurrentOffer[] {
  return db()
    .prepare(
      `SELECT offer_key, last_miles, last_seats, best_miles, last_seen_at
       FROM offer_state
       WHERE watch_id = ? AND present = 1
       ORDER BY last_miles LIMIT ?`
    )
    .all(watchId, limit) as unknown as CurrentOffer[];
}

export interface WatchSummary extends WatchRow {
  best_miles: number | null;
  best_ever_miles: number | null;
  offer_count: number;
  last_status: string | null;
}

export function watchSummaries(): WatchSummary[] {
  return db()
    .prepare(
      `SELECT w.*,
              s.best_miles,
              s.best_ever_miles,
              (SELECT COUNT(*) FROM offer_state o
                WHERE o.watch_id = w.id AND o.present = 1) AS offer_count,
              (SELECT p.status FROM polls p
                WHERE p.watch_id = w.id ORDER BY p.started_at DESC LIMIT 1) AS last_status
       FROM watches w
       LEFT JOIN watch_state s ON s.watch_id = w.id
       ORDER BY w.enabled DESC, w.name`
    )
    .all() as unknown as WatchSummary[];
}

/**
 * Snapshots older than 18 months. The change-log write policy keeps this table
 * small, but a long-lived watch still accumulates, and history that old no
 * longer informs a booking decision.
 */
export function pruneSnapshots(months = 18): number {
  const cutoff = new Date();
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  const result = db()
    .prepare("DELETE FROM snapshots WHERE observed_at < ?")
    .run(cutoff.toISOString());
  return Number(result.changes);
}

/** Compact series per watch for the dashboard glyphs. */
export function sparklineSeries(watchId: number, limit = 40): SnapshotPoint[] {
  return db()
    .prepare(
      `SELECT observed_at, MIN(miles) AS miles FROM snapshots
       WHERE watch_id = ? AND miles IS NOT NULL
       GROUP BY observed_at ORDER BY observed_at DESC LIMIT ?`
    )
    .all(watchId, limit)
    .reverse() as unknown as SnapshotPoint[];
}
