/**
 * Claude tool definitions over the award-search core.
 *
 * These wrap `seats-mcp/core` directly rather than speaking MCP over stdio.
 * Same logic, same process — so chat searches share the 15-minute cache with
 * `/search` and the poller instead of opening a second, unmetered path to the
 * upstream API.
 *
 * Tool descriptions are prescriptive about *when* to call, not just what the
 * tool does: that is what actually drives correct tool selection.
 *
 * Note on units: search output renders taxes in MAJOR units (dollars), so the
 * figures Claude reads back into value_award are already in the units that
 * tool expects. awardFromTrip's minor-to-major conversion is therefore not
 * needed on this path — but any future tool that hands a raw CollectedTrip to
 * valueAwards must go through it, or taxes are overstated 100x.
 */

import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

import {
  buildDestinationBoard,
  buildPriceCalendar,
  cabinLetterFor,
  compareProgramOffers,
  describeDestinationSets,
  DESTINATION_SET_NAMES,
  filterItineraries,
  resolveDestinations,
  valueAwards,
  type CabinLetter,
} from "seats-mcp/core";

import { collectAvailabilityCached, collectTripsCached } from "../apiCache.ts";
import { listWatches } from "../queries.ts";
import { interactiveCallsToday } from "../usage.ts";
import {
  calendarLines,
  destinationBoardLines,
  formatMiles,
  money,
  TRIP_COLUMNS,
  tripLine,
} from "./render.ts";

/**
 * Two limits on upstream Seats.aero calls, doing two different jobs.
 *
 * `perTurn` is a circuit breaker. A model that can search in a loop is the one
 * way a single question turns into dozens of calls, and the iteration ceiling
 * does not bound it — one assistant turn may issue several tool calls. This is
 * sized so it never binds on an honest question; it exists for the pathological
 * case, and a fresh allowance is granted for every user message.
 *
 * `daily` is the quota control. It counts every interactive call made today
 * from any surface, chat and /search alike, read live from `api_usage` — so it
 * still holds across page reloads and separate conversations, which a
 * per-conversation counter never did.
 *
 * Neither is mentioned to the model in normal operation. Telling it how much
 * budget is left invites it to run a worse search to save a call, and a worse
 * answer costs far more than the call does.
 */
export class CallBudget {
  // Declared explicitly rather than as constructor parameter properties:
  // Node's strip-only TypeScript mode cannot emit the implicit assignment,
  // and lib/ has to stay loadable by a bare `node file.ts`.
  readonly perTurn: number;
  readonly daily: number;
  private spent = 0;

  constructor(perTurn: number, daily: number) {
    this.perTurn = perTurn;
    this.daily = daily;
  }

  get used(): number {
    return this.spent;
  }

  get remaining(): number {
    return Math.max(0, this.perTurn - this.spent);
  }

  /** Calls left against today's interactive ceiling, across every surface. */
  get remainingToday(): number {
    return Math.max(0, this.daily - interactiveCallsToday());
  }

  /**
   * Throws when the calls would exceed either limit; the message reaches
   * Claude. Takes a count because explore_destinations spends two — checking
   * one at a time would let a round trip step over the daily ceiling between
   * its legs.
   */
  reserve(calls = 1): void {
    if (this.remainingToday < calls) {
      throw new Error(
        `Today's interactive search budget of ${this.daily} calls is spent. ` +
          `Answer from what you already retrieved and tell the user the ceiling ` +
          `resets at midnight UTC, or can be raised with INTERACTIVE_DAILY_BUDGET.`
      );
    }
    if (this.remaining < calls) {
      throw new Error(
        `This question has already used ${this.used} of ${this.perTurn} searches, which is the ` +
          `per-question ceiling. Answer from what you retrieved; the user can ask ` +
          `a follow-up to search again.`
      );
    }
  }

  record(calls: number): void {
    this.spent += calls;
  }
}

export interface WatchProposal {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  cabin: string;
  passengers: number;
  maxStops?: number;
  departAfter?: string;
  departBefore?: string;
  arriveBefore?: string;
  alertThresholdMiles?: number;
  rationale: string;
}

export interface AgentContext {
  budget: CallBudget;
  /** Watch proposals raised this turn, surfaced to the UI for confirmation. */
  proposals: WatchProposal[];
  /** Tool activity, for the progress indicator. */
  onToolStart?: (name: string) => void;
  /**
   * Every tool result, verbatim. Accumulated into the haystack the
   * fabrication detector checks the reply against — without it there is no
   * record of what the model was actually shown.
   */
  onToolResult?: (name: string, text: string) => void;
}

/**
 * Wraps a tool so its result is recorded before it reaches the model.
 * Applied centrally rather than per tool, so a tool added later cannot
 * silently escape the record.
 */
function observed<T extends { name: string; run: (...args: never[]) => unknown }>(
  ctx: AgentContext,
  tool: T
): T {
  const inner = tool.run.bind(tool) as (...args: unknown[]) => Promise<string>;
  // Patched in place so the SDK's runnable-tool type survives intact.
  (tool as unknown as { run: unknown }).run = async (...args: unknown[]) => {
    const text = await inner(...args);
    ctx.onToolResult?.(tool.name, text);
    return text;
  };
  return tool;
}

const airports = z
  .string()
  .regex(/^[A-Za-z]{3}(,[A-Za-z]{3})*$/, "Three-letter airport codes, comma-delimited");
/**
 * Exactly one airport. Used where pooling several would produce a result the
 * reader cannot attribute — a price calendar across destinations reports
 * "cheapest across whichever city won" and names none of them.
 */
const airport = z
  .string()
  .regex(/^[A-Za-z]{3}$/, "One three-letter airport code");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM 24-hour");
const cabinEnum = z.enum(["economy", "premium", "business", "first"]);

export function buildTools(ctx: AgentContext) {
  const searchItineraries = betaZodTool({
    name: "search_itineraries",
    description:
      "Find bookable award flights for a route and date, filtered by local departure/arrival time, stops, and minimum seats. " +
      "Call this whenever the user asks what flights are available, what something costs in miles, or wants options for a specific trip. " +
      "Costs one Seats.aero API call. Times are LOCAL to each airport. " +
      "A seat count of 'seats not published' means the program does not report counts (American, for example) — it does NOT mean no seats.",
    inputSchema: z.object({
      origin: airports.describe("Origin airport code(s), e.g. LAX or SFO,LAX"),
      destination: airports.describe("Destination airport code(s)"),
      startDate: isoDate.describe("Earliest departure date"),
      endDate: isoDate.optional().describe("Latest departure date; defaults to startDate"),
      cabin: cabinEnum.default("economy"),
      departAfter: localTime.optional().describe("Earliest local departure time"),
      departBefore: localTime.optional().describe("Latest local departure time"),
      arriveBefore: localTime.optional().describe("Latest local arrival time"),
      maxStops: z.number().int().min(0).max(3).optional(),
      minSeats: z.number().int().min(1).max(9).default(1).describe("Usually the passenger count"),
      sortBy: z.enum(["mileage", "duration", "departure"]).default("mileage"),
      maxResults: z.number().int().min(1).max(25).default(12),
    }),
    run: async (input) => {
      ctx.onToolStart?.("search_itineraries");
      ctx.budget.reserve();

      const cabin = cabinLetterFor(input.cabin) as CabinLetter;
      const { result, cached, apiCalls } = await collectTripsCached({
        originAirport: input.origin.toUpperCase(),
        destinationAirport: input.destination.toUpperCase(),
        startDate: input.startDate,
        endDate: input.endDate ?? input.startDate,
        cabins: input.cabin,
        onlyDirect: input.maxStops === 0 ? true : undefined,
        maxPages: 1,
      }, { source: "chat" });
      ctx.budget.record(apiCalls);

      const { matches, considered } = filterItineraries(result.items, {
        cabin,
        departAfter: input.departAfter,
        departBefore: input.departBefore,
        arriveBefore: input.arriveBefore,
        maxStops: input.maxStops,
        minSeats: input.minSeats,
        sortBy: input.sortBy,
      });

      if (matches.length === 0) {
        return `No ${input.cabin} itineraries matched out of ${considered} trips found. Suggest widening the time window, allowing more stops, or lowering minimum seats.`;
      }

      const rows = matches.slice(0, input.maxResults).map(tripLine);
      return [
        `${matches.length} of ${considered} trips match${cached ? " (from cache, so this data is up to 15 minutes old)" : ""}.`,
        TRIP_COLUMNS,
        ...rows,
        matches.length > rows.length ? `…${matches.length - rows.length} more not shown.` : "",
      ]
        .filter(Boolean)
        .join("\n");
    },
  });

  const priceCalendar = betaZodTool({
    name: "price_calendar",
    description:
      "Show the cheapest award price for each date across a range, broken out by mileage program. " +
      "Call this when the user asks which dates are cheapest, whether their date is a good one, or how prices vary across a week or month. " +
      "Costs one Seats.aero API call. Do not call it for a single date — use search_itineraries instead. " +
      "One origin and one destination only; use explore_destinations to compare several destinations.",
    inputSchema: z.object({
      origin: airport,
      destination: airport,
      startDate: isoDate,
      endDate: isoDate,
      cabin: cabinEnum.default("economy"),
    }),
    run: async (input) => {
      ctx.onToolStart?.("price_calendar");
      ctx.budget.reserve();

      const cabin = cabinLetterFor(input.cabin) as CabinLetter;
      const { result, cached, apiCalls } = await collectAvailabilityCached({
        originAirport: input.origin.toUpperCase(),
        destinationAirport: input.destination.toUpperCase(),
        startDate: input.startDate,
        endDate: input.endDate,
        cabins: input.cabin,
        maxPages: 1,
      }, { source: "chat" });
      ctx.budget.record(apiCalls);

      const calendar = buildPriceCalendar(result.items, { cabins: [cabin] });
      if (calendar.days.length === 0) {
        return `No ${input.cabin} availability found between ${input.startDate} and ${input.endDate}.`;
      }

      const rows = calendarLines(calendar, cabin);

      const cheapest = calendar.cheapest[cabin];
      const median = calendar.median[cabin];

      return [
        `Cheapest ${input.cabin} award per date${cached ? " (from cache, so this data is up to 15 minutes old)" : ""}.`,
        ...rows,
        cheapest
          ? `Cheapest overall: ${formatMiles(cheapest.miles)} mi on ${cheapest.date} via ${cheapest.source}.`
          : "",
        median ? `Median across the range: ${formatMiles(median)} mi.` : "",
      ]
        .filter(Boolean)
        .join("\n");
    },
  });

  const comparePrograms = betaZodTool({
    name: "compare_programs",
    description:
      "For each physical flight, show what different mileage programs charge for the exact same seat. " +
      "Call this when the user asks which program to book through, whether they are overpaying, or how programs compare on a route. " +
      "Costs one Seats.aero API call. Taxes are shown as charged and are NOT currency-converted.",
    inputSchema: z.object({
      origin: airports,
      destination: airports,
      date: isoDate,
      cabin: cabinEnum.default("economy"),
      minSeats: z.number().int().min(1).max(9).default(1),
    }),
    run: async (input) => {
      ctx.onToolStart?.("compare_programs");
      ctx.budget.reserve();

      const cabin = cabinLetterFor(input.cabin) as CabinLetter;
      const { result, cached, apiCalls } = await collectTripsCached({
        originAirport: input.origin.toUpperCase(),
        destinationAirport: input.destination.toUpperCase(),
        startDate: input.date,
        endDate: input.date,
        cabins: input.cabin,
        maxPages: 1,
      }, { source: "chat" });
      ctx.budget.record(apiCalls);

      const comparison = compareProgramOffers(result.items, {
        cabin,
        minSeats: input.minSeats,
      });

      if (comparison.flights.length === 0) {
        return `No flight on ${input.date} is sold by more than one program at this cabin and seat count (${comparison.distinctFlights} distinct flights seen).`;
      }

      const blocks = comparison.flights.slice(0, 8).map((flight) => {
        const t = flight.sample;
        const header = `${t.flightNumbers.join(">")}  ${t.origin} ${t.departTime ?? "-"} -> ${t.destination} ${t.arriveTime ?? "-"}  ${t.stops === 0 ? "nonstop" : `${t.stops} stop`}`;
        const lines = flight.offers.map(
          (o) =>
            `    ${o.source}: ${o.trip.miles.toLocaleString("en-US")} mi + ${money(o.trip.taxes, o.trip.taxesCurrency)}` +
            `, ${o.trip.seats > 0 ? `${o.trip.seats} seats` : "seats not published"}` +
            (o.premiumOverCheapest === 0
              ? "  <- cheapest"
              : `  (+${Math.round(o.premiumOverCheapest * 100)}%)`)
        );
        return [header, ...lines].join("\n");
      });

      return [
        `${comparison.flights.length} flights bookable via 2+ programs${cached ? " (from cache, so this data is up to 15 minutes old)" : ""}.`,
        ...blocks,
      ].join("\n");
    },
  });

  const valueAward = betaZodTool({
    name: "value_award",
    description:
      "Compute cents-per-mile for award options against a cash fare, to answer 'is this worth using miles for?'. " +
      "Call this whenever the user mentions a cash price or asks whether a redemption is good value. " +
      "Free — makes no Seats.aero API call. Taxes must be in major units (dollars), not cents.",
    inputSchema: z.object({
      cashPrice: z.number().positive().describe("Cash fare for the equivalent ticket"),
      cashPriceBasis: z.enum(["per_passenger", "total"]).default("per_passenger"),
      cashCurrency: z.string().length(3).default("USD"),
      passengers: z.number().int().min(1).max(9).default(1),
      targetCpm: z
        .number()
        .positive()
        .optional()
        .describe("Baseline valuation in cents per mile, e.g. 1.5"),
      awards: z
        .array(
          z.object({
            label: z.string().max(60),
            miles: z.number().positive().describe("Per passenger unless milesBasis is total"),
            milesBasis: z.enum(["per_passenger", "total"]).default("per_passenger"),
            taxes: z.number().nonnegative().default(0).describe("In dollars, not cents"),
            taxesCurrency: z.string().length(3).default("USD"),
          })
        )
        .min(1)
        .max(10),
    }),
    run: async (input) => {
      ctx.onToolStart?.("value_award");
      const valuation = valueAwards(input);

      const rows = valuation.awards.map(
        (a) =>
          `${a.label}: ${a.miles.toLocaleString("en-US")} mi, taxes ${a.taxesCurrency} ${a.taxes.toFixed(2)}` +
          ` -> ${a.cpm.toFixed(2)} cents/mile` +
          (a.vsTarget === undefined ? "" : ` (${a.vsTarget >= 0 ? "+" : ""}${a.vsTarget.toFixed(2)} vs target)`) +
          (a.currencyMismatch ? "  [taxes in another currency, excluded from the maths]" : "")
      );

      return [
        `Cash total: ${valuation.cashCurrency} ${valuation.cashTotal.toFixed(2)} for ${valuation.passengers} passenger(s).`,
        ...rows,
        valuation.best ? `Best value: ${valuation.best.label}.` : "",
        "Formula: (total cash - total award taxes) x 100 / total miles.",
      ]
        .filter(Boolean)
        .join("\n");
    },
  });

  const listWatchesTool = betaZodTool({
    name: "list_watches",
    description:
      "List the user's saved watches (routes being monitored on a schedule). " +
      "Call this when the user asks what they are tracking, or before proposing a new watch so you do not duplicate an existing one. " +
      "Free — reads local state, no API call.",
    inputSchema: z.object({}),
    run: async () => {
      ctx.onToolStart?.("list_watches");
      const watches = listWatches();
      if (watches.length === 0) {
        return "No watches saved yet.";
      }
      return watches
        .map(
          (w) =>
            `#${w.id} "${w.name}": ${w.origin}->${w.destination} ${w.start_date}${w.end_date !== w.start_date ? `..${w.end_date}` : ""}, ` +
            `${w.cabin}, ${w.passengers} pax, checks every ${w.poll_interval_minutes}min` +
            (w.enabled ? "" : " (paused)")
        )
        .join("\n");
    },
  });

  const proposeWatch = betaZodTool({
    name: "propose_watch",
    description:
      "Propose a saved watch that monitors a route on a schedule and emails the user when prices drop or new space appears. " +
      "Call this when the user asks to track, watch, monitor, or be alerted about a route. " +
      "This does NOT create the watch — it shows the user a confirmation card they must click. " +
      "Say so in your reply rather than claiming the watch exists. Free, no API call.",
    inputSchema: z.object({
      name: z.string().max(60).describe("Short human label, e.g. 'Thanksgiving return'"),
      origin: airports,
      destination: airports,
      startDate: isoDate,
      endDate: isoDate.optional(),
      cabin: cabinEnum.default("economy"),
      passengers: z
        .number()
        .int()
        .min(1)
        .max(9)
        .default(1)
        .describe("Also used as the minimum seat count for alerts"),
      maxStops: z.number().int().min(0).max(3).optional(),
      departAfter: localTime.optional(),
      departBefore: localTime.optional(),
      arriveBefore: localTime.optional(),
      alertThresholdMiles: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Alert when the best price falls to or below this"),
      rationale: z
        .string()
        .max(200)
        .describe("One sentence on why these settings, shown on the confirmation card"),
    }),
    run: async (input) => {
      ctx.onToolStart?.("propose_watch");
      const proposal: WatchProposal = {
        ...input,
        origin: input.origin.toUpperCase(),
        destination: input.destination.toUpperCase(),
        endDate: input.endDate ?? input.startDate,
      };
      ctx.proposals.push(proposal);

      return (
        `Proposal shown to the user for confirmation: "${proposal.name}" ${proposal.origin}->${proposal.destination}, ` +
        `${proposal.startDate}..${proposal.endDate}, ${proposal.cabin}, ${proposal.passengers} pax. ` +
        `It is NOT saved until they click Create. Tell them to confirm the card; do not say the watch is active.`
      );
    },
  });

  const exploreDestinations = betaZodTool({
    name: "explore_destinations",
    description:
      "Cheapest award price per DESTINATION, ranked. Call this for open-ended questions — " +
      "'where can I go cheaply', 'somewhere warm in November', 'best value long weekend'. " +
      "IF THE USER HAS NOT SAID ROUGHLY WHERE IN THE WORLD THEY WANT TO GO, ASK BEFORE CALLING: " +
      "a region set is a bet about scope, and the wrong bet returns a ranking that reads " +
      "authoritative while answering a different question. " +
      "Pass every airport the traveller would actually use as origin — DCA alone has almost no " +
      "long-haul partner space while IAD carries it, so 'from DC' means DCA,IAD,BWI. " +
      "Costs one API call one-way, two with a return date. " +
      "Returns PRICES ONLY: no flight numbers and no times. That is the expected shape of a " +
      "discovery answer, not an incomplete one. Use search_itineraries on a single route afterwards " +
      "if the user wants actual flights.",
    inputSchema: z.object({
      origin: airports.describe("Origin airport code(s), e.g. DCA,IAD,BWI"),
      destinations: airports
        .optional()
        .describe("Explicit candidates. Provide this OR region, not both."),
      region: z
        .enum(DESTINATION_SET_NAMES)
        .optional()
        .describe(`Named candidate set. ${describeDestinationSets()}`),
      outboundDate: isoDate,
      outboundEndDate: isoDate.optional().describe("At most 4 days after outboundDate"),
      returnDate: isoDate
        .optional()
        .describe("Omit for one-way. Supplying it adds a second API call and ranks round trips."),
      returnEndDate: isoDate.optional().describe("At most 4 days after returnDate"),
      cabin: cabinEnum.default("economy"),
      minSeats: z.number().int().min(1).max(9).default(1),
      maxDestinations: z.number().int().min(1).max(40).default(25),
      maxResults: z.number().int().min(1).max(40).default(20),
    }),
    run: async (input) => {
      ctx.onToolStart?.("explore_destinations");

      const origins = input.origin.toUpperCase().split(",");
      let resolved;
      try {
        resolved = resolveDestinations({
          destinations: input.destinations?.toUpperCase().split(","),
          region: input.region,
          origins,
          maxDestinations: input.maxDestinations,
        });
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      if (resolved.airports.length === 0) {
        return "No destination candidates remain after removing the origin airports.";
      }

      const roundTrip = input.returnDate !== undefined;
      // Reserved up front: a two-call tool that checked one at a time could
      // step over the daily ceiling between the legs.
      ctx.budget.reserve(roundTrip ? 2 : 1);

      const cabin = cabinLetterFor(input.cabin) as CabinLetter;
      const base = {
        startDate: input.outboundDate,
        endDate: input.outboundEndDate ?? input.outboundDate,
        cabins: input.cabin,
        maxPages: 1,
      };

      const outbound = await collectAvailabilityCached(
        {
          ...base,
          originAirport: origins.join(","),
          destinationAirport: resolved.airports.join(","),
        },
        { source: "chat" }
      );

      // Orientation swapped for the return, with its own date range.
      const inbound = roundTrip
        ? await collectAvailabilityCached(
            {
              ...base,
              startDate: input.returnDate as string,
              endDate: input.returnEndDate ?? (input.returnDate as string),
              originAirport: resolved.airports.join(","),
              destinationAirport: origins.join(","),
            },
            { source: "chat" }
          )
        : undefined;

      ctx.budget.record(outbound.apiCalls + (inbound?.apiCalls ?? 0));

      const board = buildDestinationBoard({
        outbound: {
          records: outbound.result.items,
          hasMore: outbound.result.hasMore,
        },
        inbound: inbound
          ? { records: inbound.result.items, hasMore: inbound.result.hasMore }
          : undefined,
        origins,
        requested: resolved.airports,
        cabin,
        minSeats: input.minSeats,
      });

      const limited = {
        ...board,
        rows: board.rows.slice(0, input.maxResults),
        outboundOnly: board.roundTrip
          ? board.outboundOnly
          : board.outboundOnly.slice(0, input.maxResults),
      };

      return destinationBoardLines(limited, {
        setName: resolved.setName,
        dropped: resolved.dropped,
        outboundDate: input.outboundDate,
        returnDate: input.returnDate,
        cached: outbound.cached && (inbound?.cached ?? true),
      });
    },
  });

  return [
    exploreDestinations,
    searchItineraries,
    priceCalendar,
    comparePrograms,
    valueAward,
    listWatchesTool,
    proposeWatch,
  ].map((tool) => observed(ctx, tool));
}
