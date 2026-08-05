/**
 * Stable identity for a single bookable offer within a watch.
 *
 * Not `CollectedTrip.signature`. That key is `date|flightNumbers` and omits
 * source and cabin on purpose, because compare_programs groups the same metal
 * *across* programs. Storage needs the opposite: the same flight on Alaska and
 * on American are two different offers whose prices move independently.
 *
 * `availabilityId` cannot be used — upstream regenerates it.
 */

import type { CollectedTrip } from "seats-mcp/core";

export function offerKey(trip: CollectedTrip): string {
  const flights = trip.flightNumbers.join(">") || "-";
  return `${trip.date}|${trip.cabin}|${trip.source}|${flights}`;
}

export interface ParsedOfferKey {
  date: string;
  cabin: string;
  source: string;
  flightNumbers: string[];
}

export function parseOfferKey(key: string): ParsedOfferKey {
  const [date = "", cabin = "", source = "", flights = "-"] = key.split("|");
  return {
    date,
    cabin,
    source,
    flightNumbers: flights === "-" ? [] : flights.split(">"),
  };
}
