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
  DISCOVERY_NO_FLIGHT_DETAIL_NOTE,
  MIXED_PROGRAM_TOTAL_NOTE,
  UNPUBLISHED_SEATS_NOTE,
  type CabinLetter,
  type CollectedTrip,
  type CurrencyAmount,
  type DestinationBoard,
  type DestinationRow,
  type LegQuote,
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

// ------------------------------------------------------------- discovery

/**
 * The destination board, as lines rather than an aligned table — the model
 * reads this, not a person, and alignment costs tokens for nothing.
 *
 * Every disclosure here is load-bearing. What was *not* searched, and what
 * came back empty for a defensible reason versus a truncated scan, is as much
 * a part of an honest answer as the ranking itself.
 */
export function destinationBoardLines(
  board: DestinationBoard,
  context: {
    readonly setName?: string;
    readonly dropped: readonly string[];
    readonly outboundDate: string;
    readonly returnDate?: string;
    readonly cached: boolean;
  }
): string {
  const lines: string[] = [];
  const origins = board.origins.join(",");

  lines.push(
    `Cheapest award prices from ${origins} over ${board.requested.length} destination(s), ` +
      `out ${context.outboundDate}${context.returnDate ? `, back ${context.returnDate}` : " (one-way)"}` +
      `${context.cached ? " (from cache, so this data is up to 15 minutes old)" : ""}.`
  );

  const rows = board.roundTrip ? board.rows : board.outboundOnly;

  if (rows.length === 0) {
    lines.push("No destination in the requested set had space.");
  } else {
    lines.push(
      board.roundTrip
        ? "Columns: dest | round-trip total | out (from, program, nonstop price) | back (to, program, nonstop price) | cheapest single-program round trip | taxes"
        : "Columns: dest | miles | from | program | nonstop price | seats | taxes"
    );

    for (const row of rows) {
      lines.push(board.roundTrip ? roundTripLine(row) : oneWayLine(row));
    }
  }

  lines.push(
    `Ranked over only the ${board.requested.length} destination(s) requested` +
      `${context.setName ? ` (set "${context.setName}")` : ""}. ` +
      `This is NOT the cheapest destination from ${origins} overall — say so if the user asked an open question.`
  );

  if (context.dropped.length > 0) {
    lines.push(`Not searched, cut by maxDestinations: ${context.dropped.join(", ")}.`);
  }
  if (board.noSpace.length > 0) {
    lines.push(
      `No space, and the scan completed, so this is a real negative: ${board.noSpace.join(", ")}.`
    );
  }
  if (board.notReached.length > 0) {
    lines.push(
      `Scan truncated: coverage is complete only up to ${formatMiles(board.cutoffMiles ?? 0)} miles. ` +
        `Not reached, may have space above that: ${board.notReached.join(", ")}.`
    );
  }
  if (board.roundTrip && board.outboundOnly.length > 0) {
    lines.push(
      `Outbound only, no return found: ${board.outboundOnly
        .map((row) => `${row.destination} (${formatMiles(row.outbound?.miles ?? 0)} out)`)
        .join(", ")}.`
    );
  }
  if (board.roundTrip && board.inboundOnly.length > 0) {
    lines.push(
      `Return only, no outbound found: ${board.inboundOnly
        .map((row) => `${row.destination} (${formatMiles(row.inbound?.miles ?? 0)} back)`)
        .join(", ")}.`
    );
  }
  if (board.unattributed > 0) {
    lines.push(
      `${board.unattributed} record(s) had no resolvable route and were excluded rather than guessed at.`
    );
  }

  if (board.roundTrip) {
    lines.push(MIXED_PROGRAM_TOTAL_NOTE);
  }
  lines.push(UNPUBLISHED_SEATS_NOTE);
  // Last, so it sits closest to the model's next token.
  lines.push(DISCOVERY_NO_FLIGHT_DETAIL_NOTE);

  return lines.join("\n");
}

function legText(quote: LegQuote | undefined, airportLabel: "from" | "to"): string {
  if (!quote) return "-";
  const airport = airportLabel === "from" ? quote.origin : quote.destination;
  const nonstop =
    quote.directMiles === undefined
      ? "no nonstop"
      : `nonstop ${formatMiles(quote.directMiles)}`;
  return `${formatMiles(quote.miles)} ${airport} ${quote.source} ${nonstop}`;
}

function taxText(row: { taxes: readonly CurrencyAmount[] }): string {
  if (row.taxes.length === 0) return "-";
  // Never summed across currencies.
  return row.taxes
    .map((amount) => `${amount.currency} ${(amount.minorUnits / 100).toFixed(2)}`)
    .join(" + ");
}

function roundTripLine(row: DestinationRow): string {
  const same = row.sameProgramTotal
    ? `${formatMiles(row.sameProgramTotal.miles)} ${row.sameProgramTotal.source}`
    : "none (no single program has both legs)";
  return [
    row.destination,
    `RT ${formatMiles(row.mixedTotalMiles ?? 0)}`,
    `out ${legText(row.outbound, "from")}`,
    `back ${legText(row.inbound, "to")}`,
    `same-program ${same}`,
    taxText(row),
  ].join("  |  ");
}

function oneWayLine(row: DestinationRow): string {
  const seats = row.outbound?.seats === undefined ? "?" : String(row.outbound.seats);
  return [
    row.destination,
    `${formatMiles(row.outbound?.miles ?? 0)} mi`,
    row.outbound?.origin ?? "-",
    row.outbound?.source ?? "-",
    row.outbound?.directMiles === undefined
      ? "no nonstop"
      : `nonstop ${formatMiles(row.outbound.directMiles)}`,
    `${seats} seats`,
    taxText(row),
  ].join("  |  ");
}
