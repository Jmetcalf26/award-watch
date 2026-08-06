"use client";

import { useMemo, useState } from "react";

import type { CollectedTrip } from "seats-mcp/core";

import { Badge, EmptyState, Seats, TableFrame } from "@/app/ui/primitives";

type SortKey = "miles" | "duration" | "depart" | "arrive" | "stops" | "seats";

const COLUMNS: {
  key: SortKey | null;
  label: string;
  align?: "right";
}[] = [
  { key: "depart", label: "Depart" },
  { key: "arrive", label: "Arrive" },
  { key: "duration", label: "Duration", align: "right" },
  { key: "stops", label: "Stops" },
  { key: null, label: "Flights" },
  { key: "miles", label: "Miles", align: "right" },
  { key: null, label: "Taxes", align: "right" },
  { key: "seats", label: "Seats", align: "right" },
  { key: null, label: "Program" },
];

function value(trip: CollectedTrip, key: SortKey): number {
  switch (key) {
    case "miles":
      return trip.miles;
    case "duration":
      return trip.durationMinutes ?? Number.POSITIVE_INFINITY;
    case "depart":
      return trip.departMinutes ?? Number.POSITIVE_INFINITY;
    case "arrive":
      return trip.arriveDayOffset * 1440 + (trip.arriveMinutes ?? 0);
    case "stops":
      return trip.stops;
    case "seats":
      // Unpublished counts sort last rather than reading as zero.
      return trip.seats > 0 ? trip.seats : Number.POSITIVE_INFINITY;
  }
}

function duration(minutes?: number): string {
  if (minutes === undefined) return "—";
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
}

function money(minor?: number, currency?: string): string {
  // Seats.aero reports minor units: 560 is 5.60.
  if (minor === undefined) return "—";
  return `${currency ?? ""} ${(minor / 100).toFixed(2)}`.trim();
}

export function ResultsTable({ trips }: { trips: CollectedTrip[] }) {
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({
    key: "miles",
    asc: true,
  });

  // Sorting is in-memory: a column click must never cost an API call.
  const rows = useMemo(() => {
    const sorted = [...trips].sort(
      (a, b) => value(a, sort.key) - value(b, sort.key)
    );
    return sort.asc ? sorted : sorted.reverse();
  }, [trips, sort]);

  const multiDate = new Set(trips.map((trip) => trip.date)).size > 1;
  // The cheapest row is worth calling out; it is what most searches are for.
  const best = useMemo(
    () => trips.reduce((min, trip) => Math.min(min, trip.miles), Infinity),
    [trips]
  );

  function toggle(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, asc: !current.asc }
        : { key, asc: key !== "seats" }
    );
  }

  if (trips.length === 0) {
    return (
      <EmptyState title="No itineraries matched">
        Try widening the time window, lowering the minimum seats, or allowing
        more stops.
      </EmptyState>
    );
  }

  return (
    <TableFrame>
      <table className="data-table min-w-3xl">
        <thead>
          <tr>
            {multiDate ? <th>Date</th> : null}
            {COLUMNS.map((column) => (
              <th
                key={column.label}
                className={column.align === "right" ? "align-right" : ""}
                aria-sort={
                  sort.key === column.key
                    ? sort.asc
                      ? "ascending"
                      : "descending"
                    : undefined
                }
              >
                {column.key ? (
                  <button
                    type="button"
                    onClick={() => toggle(column.key as SortKey)}
                    className="inline-flex items-center gap-1 uppercase transition-colors hover:text-ink"
                  >
                    {column.label}
                    <span
                      className={
                        sort.key === column.key ? "text-accent" : "opacity-0"
                      }
                      aria-hidden="true"
                    >
                      {sort.key === column.key && !sort.asc ? "▼" : "▲"}
                    </span>
                  </button>
                ) : (
                  column.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((trip, index) => (
            <tr
              key={`${trip.availabilityId}-${trip.signature}-${trip.source}-${index}`}
            >
              {multiDate ? (
                <td className="numeric whitespace-nowrap">{trip.date}</td>
              ) : null}
              <td className="numeric">{trip.departTime ?? "—"}</td>
              <td className="numeric whitespace-nowrap">
                {trip.arriveTime ?? "—"}
                {trip.arriveDayOffset > 0 ? (
                  <span
                    className="ml-1 text-xs text-warn"
                    title={`Arrives ${trip.arriveDayOffset} day later`}
                  >
                    +{trip.arriveDayOffset}
                  </span>
                ) : null}
              </td>
              <td className="numeric align-right text-muted">
                {duration(trip.durationMinutes)}
              </td>
              <td className="whitespace-nowrap">
                {trip.stops === 0 ? (
                  <Badge tone="good">nonstop</Badge>
                ) : (
                  <span className="text-sm">
                    {trip.stops}
                    {trip.connections.length > 0 ? (
                      <span className="iata ml-1.5 text-xs text-muted">
                        {trip.connections.join(" ")}
                      </span>
                    ) : null}
                  </span>
                )}
              </td>
              <td className="numeric whitespace-nowrap">
                {trip.flightNumbers.join(" › ")}
              </td>
              <td className="numeric align-right font-semibold">
                {trip.miles.toLocaleString("en-US")}
                {trip.miles === best ? (
                  <span className="ml-1.5 text-[0.6875rem] font-medium text-good">
                    best
                  </span>
                ) : null}
              </td>
              <td className="numeric align-right text-muted">
                {money(trip.taxes, trip.taxesCurrency)}
              </td>
              <td className="numeric align-right">
                <Seats count={trip.seats} />
              </td>
              <td className="text-muted">{trip.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableFrame>
  );
}
