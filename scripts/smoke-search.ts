/**
 * Phase 3 gate: prove the extracted core runs outside MCP, from this app,
 * against the real API. Costs one Seats.aero call.
 *
 * Run: npm run smoke
 */

import { awardFromTrip, searchItineraries, valueAwards } from "seats-mcp/core";

const result = await searchItineraries({
  originAirport: "LAX",
  destinationAirport: "DCA",
  startDate: "2026-11-22",
  cabin: "Y",
  departAfter: "09:00",
  departBefore: "13:00",
  minSeats: 2,
});

console.log(
  `API calls: ${result.collection.pages}  scanned: ${result.collection.scanned}  ` +
    `trips: ${result.considered}  matches: ${result.matches.length}`
);
console.log();

for (const trip of result.matches.slice(0, 5)) {
  console.log(
    [
      trip.date,
      (trip.departTime ?? "-").padEnd(5),
      "->",
      (trip.arriveTime ?? "-").padEnd(5),
      String(trip.miles).padStart(7),
      "mi",
      (trip.source ?? "").padEnd(9),
      trip.flightNumbers.join(">"),
      trip.seats > 0 ? `${trip.seats} seats` : "seats not published",
    ].join(" ")
  );
}

// The 100x trap: awardFromTrip is the only supported conversion.
const cheapest = result.matches[0];
if (cheapest) {
  const valuation = valueAwards({
    cashPrice: 218,
    passengers: 2,
    targetCpm: 1.5,
    awards: [awardFromTrip(cheapest)],
  });
  const [valued] = valuation.awards;
  console.log();
  console.log(
    `Valuation vs USD 218/pax x2: ${valued?.label} -> ${valued?.cpm.toFixed(2)}c per mile ` +
      `(taxes ${valued?.taxesCurrency} ${valued?.taxes.toFixed(2)})`
  );
}
