/**
 * A short-lived local cache in front of the Seats.aero collectors.
 *
 * The upstream cached-search endpoint is already serving cached data, so a
 * 15-minute local TTL costs nothing in freshness and removes the quota tax of
 * back-navigation, refreshes, and re-sorting. Shared with the poller, which is
 * why it lives in SQLite rather than in process memory.
 *
 * This is also the single chokepoint through which every upstream call in the
 * app passes, so it is where usage is recorded. Callers must say who they are
 * — the quota meter is only honest if nothing reaches upstream untagged.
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
import { logger, stopwatch } from "./log.ts";
import { recordApiCall, type UsageSource } from "./usage.ts";

const TTL_MS = 15 * 60 * 1000;
const log = logger("api");

export interface CachedCollection<T> {
  readonly result: CollectResult<T>;
  readonly cached: boolean;
  /** Calls actually issued upstream: zero on a hit. */
  readonly apiCalls: number;
}

export interface CollectContext {
  source: UsageSource;
  watchId?: number;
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
  kind: "trips" | "availability",
  options: CollectOptions,
  context: CollectContext,
  fetcher: (options: CollectOptions) => Promise<CollectResult<T>>
): Promise<CachedCollection<T>> {
  const key = cacheKey(kind, options);
  const database = db();
  const elapsed = stopwatch();
  const route = `${options.originAirport}-${options.destinationAirport} ${options.startDate}${
    options.endDate && options.endDate !== options.startDate ? `..${options.endDate}` : ""
  }`;

  const row = database
    .prepare("SELECT fetched_at, payload FROM api_cache WHERE key = ?")
    .get(key) as { fetched_at: string; payload: string } | undefined;

  if (row && Date.now() - Date.parse(row.fetched_at) < TTL_MS) {
    const result = JSON.parse(row.payload) as CollectResult<T>;
    const durationMs = elapsed();

    recordApiCall({
      source: context.source,
      kind,
      route,
      calls: 0,
      cacheHit: true,
      scanned: result.scanned,
      durationMs,
      watchId: context.watchId,
    });
    log.debug("cache hit", { source: context.source, kind, route, ms: durationMs });

    return { result, cached: true, apiCalls: 0 };
  }

  let result: CollectResult<T>;
  try {
    result = await fetcher(options);
  } catch (error) {
    const message = log.exception("upstream call failed", error, {
      source: context.source,
      kind,
      route,
      ms: elapsed(),
    });
    // Still recorded: a failed call can consume quota, and an unrecorded
    // failure makes the meter look better than reality.
    recordApiCall({
      source: context.source,
      kind,
      route,
      calls: 1,
      cacheHit: false,
      durationMs: elapsed(),
      watchId: context.watchId,
    });
    throw new Error(message);
  }

  const durationMs = elapsed();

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

  recordApiCall({
    source: context.source,
    kind,
    route,
    calls: result.pages,
    cacheHit: false,
    scanned: result.scanned,
    durationMs,
    watchId: context.watchId,
  });
  log.info("upstream search", {
    source: context.source,
    kind,
    route,
    calls: result.pages,
    scanned: result.scanned,
    ms: durationMs,
  });

  return { result, cached: false, apiCalls: result.pages };
}

export function collectTripsCached(
  options: CollectOptions,
  context: CollectContext
): Promise<CachedCollection<CollectedTrip>> {
  return cached("trips", options, context, collectTrips);
}

export function collectAvailabilityCached(
  options: CollectOptions,
  context: CollectContext
): Promise<CachedCollection<SeatsAvailability>> {
  return cached("availability", options, context, collectAvailability);
}

/** Drops entries past their TTL. Cheap enough to call from the poller. */
export function pruneApiCache(): number {
  const cutoff = new Date(Date.now() - TTL_MS).toISOString();
  const result = db()
    .prepare("DELETE FROM api_cache WHERE fetched_at < ?")
    .run(cutoff);
  return Number(result.changes);
}
