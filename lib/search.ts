/**
 * Search parameter parsing and execution.
 *
 * The URL is the source of truth for an ad-hoc search, so results are
 * shareable, bookmarkable, and correct under back-navigation. Parsing is
 * lenient: a malformed query yields a validation message, never a 500.
 */

import {
  buildPriceCalendar,
  CABIN_CLASSES,
  cabinLetterFor,
  filterItineraries,
  SOURCES,
  type CabinLetter,
  type CollectedTrip,
  type CollectOptions,
  type ItinerarySort,
  type PriceCalendar,
} from "seats-mcp/core";

import { collectAvailabilityCached, collectTripsCached } from "./apiCache.ts";

export type CabinClass = (typeof CABIN_CLASSES)[number];

export interface SearchQuery {
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  cabin: CabinClass;
  departAfter?: string;
  departBefore?: string;
  arriveAfter?: string;
  arriveBefore?: string;
  maxStops?: number;
  minSeats: number;
  sortBy: ItinerarySort;
  sources?: string;
  maxPages: number;
}

export type RawParams = Record<string, string | string[] | undefined>;

const AIRPORTS = /^[A-Za-z]{3}(,[A-Za-z]{3})*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function one(params: RawParams, name: string): string | undefined {
  const value = params[name];
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

export interface ParseResult {
  query?: SearchQuery;
  errors: string[];
  /** True when the URL carries no search at all, so the form shows empty. */
  empty: boolean;
}

export function parseSearchParams(params: RawParams): ParseResult {
  const origin = one(params, "origin")?.toUpperCase();
  const destination = one(params, "destination")?.toUpperCase();
  const startDate = one(params, "startDate");

  if (!origin && !destination && !startDate) {
    return { errors: [], empty: true };
  }

  const errors: string[] = [];

  if (!origin || !AIRPORTS.test(origin)) {
    errors.push("Origin must be one or more 3-letter airport codes, e.g. LAX or SFO,LAX.");
  }
  if (!destination || !AIRPORTS.test(destination)) {
    errors.push("Destination must be one or more 3-letter airport codes.");
  }
  if (!startDate || !DATE.test(startDate)) {
    errors.push("Start date must be YYYY-MM-DD.");
  }

  const explicitEnd = one(params, "endDate");
  const endDate = explicitEnd ?? startDate;
  // Only complain about the end date the user actually typed; when it defaults
  // from an invalid start date, the start-date error already says it.
  if (explicitEnd && !DATE.test(explicitEnd)) {
    errors.push("End date must be YYYY-MM-DD.");
  }
  if (startDate && endDate && endDate < startDate) {
    errors.push("End date is before the start date.");
  }

  const cabinRaw = one(params, "cabin") ?? "economy";
  if (!(CABIN_CLASSES as readonly string[]).includes(cabinRaw)) {
    errors.push(`Cabin must be one of ${CABIN_CLASSES.join(", ")}.`);
  }

  for (const name of ["departAfter", "departBefore", "arriveAfter", "arriveBefore"]) {
    const value = one(params, name);
    if (value && !TIME.test(value)) {
      errors.push(`${name} must be a 24-hour local time such as 09:00.`);
    }
  }

  const sources = one(params, "sources");
  if (sources) {
    const bad = sources
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && !(SOURCES as readonly string[]).includes(s));
    if (bad.length > 0) {
      errors.push(`Unknown mileage program(s): ${bad.join(", ")}.`);
    }
  }

  const number = (name: string, fallback: number, min: number, max: number) => {
    const raw = one(params, name);
    if (raw === undefined) return fallback;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < min || value > max) {
      errors.push(`${name} must be a whole number between ${min} and ${max}.`);
      return fallback;
    }
    return value;
  };

  const maxStopsRaw = one(params, "maxStops");
  const maxStops =
    maxStopsRaw === undefined || maxStopsRaw === ""
      ? undefined
      : number("maxStops", 0, 0, 3);
  const minSeats = number("minSeats", 1, 1, 9);
  const maxPages = number("maxPages", 1, 1, 3);

  const sortRaw = one(params, "sortBy") ?? "mileage";
  const sortBy: ItinerarySort =
    sortRaw === "duration" || sortRaw === "departure" ? sortRaw : "mileage";

  if (errors.length > 0) {
    return { errors, empty: false };
  }

  return {
    empty: false,
    errors: [],
    query: {
      origin: origin as string,
      destination: destination as string,
      startDate: startDate as string,
      endDate: endDate as string,
      cabin: cabinRaw as CabinClass,
      departAfter: one(params, "departAfter"),
      departBefore: one(params, "departBefore"),
      arriveAfter: one(params, "arriveAfter"),
      arriveBefore: one(params, "arriveBefore"),
      maxStops,
      minSeats,
      sortBy,
      sources,
      maxPages,
    },
  };
}

export interface SearchOutcome {
  matches: CollectedTrip[];
  considered: number;
  scanned: number;
  apiCalls: number;
  cached: boolean;
  warnings: string[];
  calendar?: PriceCalendar;
  calendarCached?: boolean;
}

function collectOptions(query: SearchQuery): CollectOptions {
  return {
    originAirport: query.origin,
    destinationAirport: query.destination,
    startDate: query.startDate,
    endDate: query.endDate,
    cabins: query.cabin,
    sources: query.sources,
    onlyDirect: query.maxStops === 0 ? true : undefined,
    maxPages: query.maxPages,
  };
}

/**
 * Runs the search. Deliberately composes the cached collector with the pure
 * filter rather than calling `searchItineraries`, so the cache sits between
 * the network and the logic.
 */
export async function runSearch(query: SearchQuery): Promise<SearchOutcome> {
  const cabin = cabinLetterFor(query.cabin) as CabinLetter;
  const { result, cached, apiCalls } = await collectTripsCached(
    collectOptions(query),
    { source: "search" }
  );

  const filtered = filterItineraries(result.items, {
    cabin,
    departAfter: query.departAfter,
    departBefore: query.departBefore,
    arriveAfter: query.arriveAfter,
    arriveBefore: query.arriveBefore,
    maxStops: query.maxStops,
    minSeats: query.minSeats,
    sortBy: query.sortBy,
  });

  return {
    matches: [...filtered.matches],
    considered: filtered.considered,
    scanned: result.scanned,
    apiCalls,
    cached,
    warnings: result.warnings,
  };
}

/** Cheapest-per-date strip shown above the results. One extra API call. */
export async function runCalendar(
  query: SearchQuery
): Promise<{ calendar: PriceCalendar; cached: boolean; apiCalls: number }> {
  const cabin = cabinLetterFor(query.cabin) as CabinLetter;
  const { result, cached, apiCalls } = await collectAvailabilityCached(
    { ...collectOptions(query), maxPages: 1 },
    { source: "search" }
  );

  return {
    calendar: buildPriceCalendar(result.items, { cabins: [cabin] }),
    cached,
    apiCalls,
  };
}

export function toSearchParams(query: SearchQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") {
      params.set(key, String(value));
    }
  }
  return params;
}
