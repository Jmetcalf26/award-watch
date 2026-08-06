/**
 * Detects flight detail in a reply that appears in no tool result.
 *
 * Built after the assistant produced a table of flight numbers, times and
 * prices for a question it had no data for, and admitted as much when
 * challenged: "The prices, flight numbers, and times in my last message
 * weren't real data — I wrote them as if I had searched when I hadn't."
 *
 * ## What this does not do
 *
 * It only catches **lexically novel** invention. If the model copies a real
 * flight number out of the Orlando rows and attributes it to Miami, that token
 * is in the haystack and nothing here will fire. That mis-attribution is the
 * original bug class and it is addressed upstream, by rendering the route on
 * every row so the rows are attributable in the first place. **A clean result
 * here is not evidence that an answer is correct.**
 *
 * ## Why it never blocks
 *
 * The reply streams to the browser token by token. Blocking would mean
 * buffering the whole thing, and a false positive suppressing a correct answer
 * is worse than the disease. This logs, badges `/activity`, and stops there.
 */

/** Two letters and up to four digits: AA1234, AA 1234, DL5682. */
const FLIGHT_NUMBER = /\b([A-Z]{2})\s?(\d{1,4})\b/g;

/** 24-hour local times, the form every tool renders. */
const TIME = /\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g;

/**
 * Tokens that match FLIGHT_NUMBER but are not flight numbers. Gates and
 * terminals are the realistic collisions in this domain; the rest are units
 * and abbreviations that show up in ordinary prose about awards.
 */
const NOT_A_FLIGHT = new Set([
  "Q1", "Q2", "Q3", "Q4",
  "T1", "T2", "T3", "T4", "T5",
  "B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9",
  "US", "RT", "ID", "PM", "AM",
]);

function normalize(airline: string, number: string): string {
  return `${airline}${number}`;
}

function flightNumbersIn(text: string): Set<string> {
  const found = new Set<string>();
  for (const match of text.matchAll(FLIGHT_NUMBER)) {
    const airline = match[1] as string;
    const number = match[2] as string;
    const token = normalize(airline, number);
    if (!NOT_A_FLIGHT.has(token) && !NOT_A_FLIGHT.has(airline)) {
      found.add(token);
    }
  }
  return found;
}

function timesIn(text: string): Set<string> {
  // Normalised so 9:05 and 09:05 compare equal.
  return new Set(
    [...text.matchAll(TIME)].map((match) => {
      const [hours, minutes] = (match[0] as string).split(":");
      return `${String(Number(hours)).padStart(2, "0")}:${minutes}`;
    })
  );
}

/** Tools whose results actually contain flight numbers and times. */
const ITINERARY_TOOLS = new Set(["search_itineraries", "compare_programs"]);

export interface FabricationReport {
  /** Flight numbers in the reply that appear in no tool result. */
  readonly flightNumbers: readonly string[];
  /** Local times in the reply that appear in no tool result. */
  readonly times: readonly string[];
  /** Structural problems, e.g. a flight table with no itinerary tool run. */
  readonly structural: readonly string[];
  readonly count: number;
}

export function detectUnsourced(
  reply: string,
  haystack: string,
  toolsUsed: readonly string[]
): FabricationReport {
  const sourcedFlights = flightNumbersIn(haystack);
  const sourcedTimes = timesIn(haystack);

  const flightNumbers = [...flightNumbersIn(reply)].filter(
    (token) => !sourcedFlights.has(token)
  );
  const times = [...timesIn(reply)].filter((token) => !sourcedTimes.has(token));

  const structural: string[] = [];
  const ranItinerary = toolsUsed.some((tool) => ITINERARY_TOOLS.has(tool));

  // The exact shape of the observed failure: a flight table assembled from a
  // search that returns no flights.
  if (!ranItinerary && /^\s*\|.*\bflight\b/im.test(reply)) {
    structural.push("table with a Flight column, but no itinerary tool ran");
  }
  if (!ranItinerary && flightNumbers.length > 0) {
    structural.push("flight numbers stated, but no itinerary tool ran");
  }

  return {
    flightNumbers: flightNumbers.sort(),
    times: times.sort(),
    structural,
    count: flightNumbers.length + times.length + structural.length,
  };
}

/** One-line summary for the log and the /activity badge. */
export function describeFabrication(report: FabricationReport): string {
  return [
    ...report.structural,
    report.flightNumbers.length > 0
      ? `unsourced flight numbers: ${report.flightNumbers.join(", ")}`
      : undefined,
    report.times.length > 0
      ? `unsourced times: ${report.times.join(", ")}`
      : undefined,
  ]
    .filter(Boolean)
    .join("; ");
}
