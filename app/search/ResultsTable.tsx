"use client";

import { useMemo, useState } from "react";

import type { CollectedTrip } from "seats-mcp/core";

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

  function toggle(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, asc: !current.asc }
        : { key, asc: key !== "seats" }
    );
  }

  if (trips.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-neutral-300 p-8 text-center text-sm text-neutral-500 dark:border-neutral-700">
        No itineraries matched. Try widening the time window, lowering min
        seats, or allowing more stops.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
      <table className="w-full min-w-3xl border-collapse text-sm">
        <thead className="bg-neutral-100 text-left dark:bg-neutral-900">
          <tr>
            {multiDate ? (
              <th className="px-3 py-2 font-medium text-neutral-500">Date</th>
            ) : null}
            {COLUMNS.map((column) => (
              <th
                key={column.label}
                className={`px-3 py-2 font-medium text-neutral-500 ${
                  column.align === "right" ? "text-right" : ""
                }`}
              >
                {column.key ? (
                  <button
                    type="button"
                    onClick={() => toggle(column.key as SortKey)}
                    className="hover:text-neutral-900 dark:hover:text-neutral-100"
                  >
                    {column.label}
                    {sort.key === column.key ? (sort.asc ? " ↑" : " ↓") : ""}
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
              className="border-t border-neutral-200 dark:border-neutral-800"
            >
              {multiDate ? (
                <td className="numeric px-3 py-2 whitespace-nowrap">
                  {trip.date}
                </td>
              ) : null}
              <td className="numeric px-3 py-2">{trip.departTime ?? "—"}</td>
              <td className="numeric px-3 py-2 whitespace-nowrap">
                {trip.arriveTime ?? "—"}
                {trip.arriveDayOffset > 0 ? (
                  <span className="ml-1 text-xs text-amber-600 dark:text-amber-500">
                    +{trip.arriveDayOffset}
                  </span>
                ) : null}
              </td>
              <td className="numeric px-3 py-2 text-right">
                {duration(trip.durationMinutes)}
              </td>
              <td className="px-3 py-2 whitespace-nowrap">
                {trip.stops === 0 ? (
                  <span className="font-medium text-emerald-700 dark:text-emerald-500">
                    nonstop
                  </span>
                ) : (
                  <>
                    {trip.stops}
                    {trip.connections.length > 0 ? (
                      <span className="ml-1 text-neutral-500">
                        {trip.connections.join(", ")}
                      </span>
                    ) : null}
                  </>
                )}
              </td>
              <td className="numeric px-3 py-2 whitespace-nowrap">
                {trip.flightNumbers.join(" › ")}
              </td>
              <td className="numeric px-3 py-2 text-right font-medium">
                {trip.miles.toLocaleString("en-US")}
              </td>
              <td className="numeric px-3 py-2 text-right text-neutral-500">
                {money(trip.taxes, trip.taxesCurrency)}
              </td>
              <td className="numeric px-3 py-2 text-right">
                {trip.seats > 0 ? (
                  trip.seats
                ) : (
                  <span
                    className="text-neutral-400"
                    title="This program does not publish seat counts"
                  >
                    ?
                  </span>
                )}
              </td>
              <td className="px-3 py-2">{trip.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
