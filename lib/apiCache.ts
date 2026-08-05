/**
 * A short-lived local cache in front of the Seats.aero collectors.
 *
 * The upstream cached-search endpoint is already serving cached data, so a
 * 15-minute local TTL costs nothing in freshness and removes the quota tax of
 * back-navigation, refreshes, and re-sorting. Shared with the poller, which is
 * why it lives in SQLite rather than in process memory.
 */

import { createHash } from "node:crypto";

import {
  collectAvailability,
  collectTrips,
  type CollectedTrip,
  type CollectOptions,
  type CollectResult,
  type SeatsAvailability,
} from "seats-mcp/core";

import { db, nowIso } from "./db.ts";

const TTL_MS = 15 * 60 * 1000;

export interface CachedCollection<T> {
  readonly result: CollectResult<T>;
  readonly cached: boolean;
  /** Calls actually issued upstream: zero on a hit. */
  readonly apiCalls: number;
}

function cacheKey(kind: string, options: CollectOptions): string {
  // Sorted keys so field order in the caller cannot fragment the cache.
  const normalised = Object.fromEntries(
    Object.entries(options)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
  );
  return createHash("sha256")
    .update(`${kind}:${JSON.stringify(normalised)}`)
    .digest("hex");
}

async function cached<T>(
  kind: string,
  options: CollectOptions,
  fetcher: (options: CollectOptions) => Promise<CollectResult<T>>
): Promise<CachedCollection<T>> {
  const key = cacheKey(kind, options);
  const database = db();

  const row = database
    .prepare("SELECT fetched_at, payload FROM api_cache WHERE key = ?")
    .get(key) as { fetched_at: string; payload: string } | undefined;

  if (row && Date.now() - Date.parse(row.fetched_at) < TTL_MS) {
    return {
      result: JSON.parse(row.payload) as CollectResult<T>,
      cached: true,
      apiCalls: 0,
    };
  }

  const result = await fetcher(options);

  database
    .prepare(
      `INSERT INTO api_cache (key, fetched_at, payload, api_calls)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         fetched_at = excluded.fetched_at,
         payload = excluded.payload,
         api_calls = excluded.api_calls`
    )
    .run(key, nowIso(), JSON.stringify(result), result.pages);

  return { result, cached: false, apiCalls: result.pages };
}

export function collectTripsCached(
  options: CollectOptions
): Promise<CachedCollection<CollectedTrip>> {
  return cached("trips", options, collectTrips);
}

export function collectAvailabilityCached(
  options: CollectOptions
): Promise<CachedCollection<SeatsAvailability>> {
  return cached("availability", options, collectAvailability);
}

/** Drops entries past their TTL. Cheap enough to call from the poller. */
export function pruneApiCache(): number {
  const cutoff = new Date(Date.now() - TTL_MS).toISOString();
  const result = db()
    .prepare("DELETE FROM api_cache WHERE fetched_at < ?")
    .run(cutoff);
  return Number(result.changes);
}
