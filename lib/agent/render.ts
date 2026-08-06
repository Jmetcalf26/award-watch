/**
 * Text rendering of tool results for the model.
 *
 * Split out of tools.ts, which was carrying schemas, execution and formatting
 * in one 480-line file. Everything here is pure, so it can be tested without a
 * model or a network.
 *
 * The rule these renderers exist to enforce: **a row must always say what it
 * is a row about.** `tripLine` used to omit the route, so a search across
 * twelve destinations produced twelve destinations' worth of rows that all
 * looked alike. Asked which city each belonged to, the only text on screen
 * naming a city was the query echo — and the model filled the gap by inventing
 * flights. Attribution is not decoration; it is what makes the answer
 * checkable.
 */

import {
  routeOf,
  type CabinLetter,
  type CollectedTrip,
  type PriceCalendar,
} from "seats-mcp/core";

/** Seats.aero reports minor units: 560 is 5.60. */
export function money(minor?: number, currency?: string): string {
  if (minor === undefined) return "-";
  return `${currency ?? ""} ${(minor / 100).toFixed(2)}`.trim();
}

export function formatMiles(miles: number): string {
  return miles.toLocaleString("en-US");
}

export const TRIP_COLUMNS =
  "Columns: # route date depart->arrive duration stops flights miles taxes seats program";

export function tripLine(trip: CollectedTrip, index: number): string {
  const arrive = trip.arriveTime
    ? trip.arriveDayOffset > 0
      ? `+${trip.arriveDayOffset} ${trip.arriveTime}`
      : trip.arriveTime
    : "-";
  const stops =
    trip.stops === 0
      ? "nonstop"
      : `${trip.stops} via ${trip.connections.join(",") || "?"}`;
  const seats = trip.seats > 0 ? `${trip.seats} seats` : "seats not published";

  return [
    `${index + 1}.`,
    // `???-DCA` when upstream did not supply an endpoint. Never blank: a blank
    // cell is what a reader fills in from the query header.
    routeOf(trip),
    trip.date,
    `${trip.departTime ?? "-"}->${arrive}`,
    formatDuration(trip.durationMinutes),
    stops,
    trip.flightNumbers.join(">") || "-",
    `${formatMiles(trip.miles)} mi`,
    `+${money(trip.taxes, trip.taxesCurrency)}`,
    seats,
    trip.source,
  ].join("  ");
}

function formatDuration(minutes?: number): string {
  if (minutes === undefined) return "-";
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * One line per date. Only ever called for a single route — the web
 * `price_calendar` tool rejects airport lists, because a calendar spanning
 * routes reports "cheapest across whichever destination happened to win" and
 * says nothing about which.
 */
export function calendarLines(
  calendar: PriceCalendar,
  cabin: CabinLetter
): string[] {
  return calendar.days.map((day) => {
    const best = day.best[cabin];
    return best
      ? `${day.date}  ${formatMiles(best.miles)} mi  ${best.source}${
          best.direct ? "  nonstop available" : ""
        }`
      : `${day.date}  -`;
  });
}
