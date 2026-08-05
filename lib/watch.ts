/**
 * Translating a stored watch row into the search the core understands.
 */

import { cabinLetterFor, type CabinLetter, type CollectOptions } from "seats-mcp/core";

import type { WatchRow } from "./queries.ts";

export function watchCollectOptions(watch: WatchRow): CollectOptions {
  return {
    originAirport: watch.origin,
    destinationAirport: watch.destination,
    startDate: watch.start_date,
    endDate: watch.end_date,
    cabins: watch.cabin,
    sources: watch.sources ?? undefined,
    carriers: watch.carriers ?? undefined,
    onlyDirect: watch.max_stops === 0 ? true : undefined,
    maxPages: watch.max_pages,
  };
}

export function watchCabin(watch: WatchRow): CabinLetter {
  return (cabinLetterFor(watch.cabin) ?? "Y") as CabinLetter;
}

export interface WatchFilter {
  cabin: CabinLetter;
  departAfter?: string;
  departBefore?: string;
  arriveAfter?: string;
  arriveBefore?: string;
  maxStops?: number;
  minSeats: number;
}

export function watchFilter(watch: WatchRow): WatchFilter {
  return {
    cabin: watchCabin(watch),
    departAfter: watch.depart_after ?? undefined,
    departBefore: watch.depart_before ?? undefined,
    arriveAfter: watch.arrive_after ?? undefined,
    arriveBefore: watch.arrive_before ?? undefined,
    maxStops: watch.max_stops ?? undefined,
    // A watch for two people should only alert on space for two.
    minSeats: watch.passengers,
  };
}

/** API calls per day at the current interval, shown next to the interval control. */
export function dailyCallCost(
  pollIntervalMinutes: number,
  maxPages: number
): number {
  return Math.round((1440 / pollIntervalMinutes) * maxPages);
}
