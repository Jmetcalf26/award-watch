/**
 * When a poll is worth an email, and what it says.
 *
 * The governing rule: at most one message per watch per poll, a digest of
 * every transition. Zero transitions means zero email. That single constraint
 * does most of the anti-spam work; the rest is the notified_miles clause
 * below, which stops an oscillating price from mailing on every swing.
 */

import type { CollectedTrip } from "seats-mcp/core";

import type { OfferStateRow, WatchRow, WatchStateRow } from "./queries.ts";

export type TransitionKind = "new_offer" | "price_drop" | "threshold";

export interface Transition {
  kind: TransitionKind;
  offerKey?: string;
  trip?: CollectedTrip;
  fromMiles?: number;
  toMiles: number;
}

const REAPPEARANCE_MS = 24 * 60 * 60 * 1000;

export interface EvaluateInput {
  watch: WatchRow;
  prior: Map<string, OfferStateRow>;
  current: Map<string, CollectedTrip>;
  priorWatchState?: WatchStateRow;
  now: Date;
}

export interface Evaluation {
  transitions: Transition[];
  /** Latch state to persist, so a threshold fires once rather than every poll. */
  thresholdLatched: boolean;
  /** True when a digest should be suppressed because one went out recently. */
  withinCooldown: boolean;
}

export function evaluateTransitions({
  watch,
  prior,
  current,
  priorWatchState,
  now,
}: EvaluateInput): Evaluation {
  const transitions: Transition[] = [];

  for (const [key, trip] of current) {
    const before = prior.get(key);

    if (!before) {
      if (watch.alert_on_new) {
        transitions.push({ kind: "new_offer", offerKey: key, trip, toMiles: trip.miles });
      }
      continue;
    }

    // A gap shorter than a day is usually upstream paging flakiness, not the
    // offer genuinely coming back, so it does not count as new.
    const goneLongEnough =
      before.present === 0 &&
      now.getTime() - Date.parse(before.last_seen_at) > REAPPEARANCE_MS;

    if (goneLongEnough) {
      if (watch.alert_on_new) {
        transitions.push({ kind: "new_offer", offerKey: key, trip, toMiles: trip.miles });
      }
      continue;
    }

    const dropped = trip.miles <= before.last_miles * (1 - watch.alert_drop_pct);
    // Only report a price below the one already reported. Without this a
    // price bouncing 60k -> 50k -> 60k -> 50k mails on every dip.
    const belowLastReported =
      trip.miles < (before.notified_miles ?? before.last_miles);

    if (dropped && belowLastReported) {
      transitions.push({
        kind: "price_drop",
        offerKey: key,
        trip,
        fromMiles: before.last_miles,
        toMiles: trip.miles,
      });
    }
  }

  const bestNow = [...current.values()].reduce<number | undefined>(
    (best, trip) => (best === undefined || trip.miles < best ? trip.miles : best),
    undefined
  );

  const threshold = watch.alert_threshold_miles;
  let latched = priorWatchState?.threshold_latched === 1;

  if (threshold !== null && threshold !== undefined && bestNow !== undefined) {
    if (!latched && bestNow <= threshold) {
      transitions.push({ kind: "threshold", toMiles: bestNow });
      latched = true;
    } else if (latched && bestNow > threshold * 1.05) {
      // Small hysteresis band so a price hovering at the threshold does not
      // latch and unlatch on alternating polls.
      latched = false;
    }
  }

  const lastAlertAt = priorWatchState?.last_alert_at;
  const withinCooldown = Boolean(
    lastAlertAt &&
      now.getTime() - Date.parse(lastAlertAt) <
        watch.alert_cooldown_minutes * 60_000
  );

  return { transitions, thresholdLatched: latched, withinCooldown };
}

function miles(value: number): string {
  return value.toLocaleString("en-US");
}

function describe(transition: Transition): string {
  const trip = transition.trip;
  const flight = trip ? trip.flightNumbers.join(" > ") : "";
  const when = trip ? `${trip.date} ${trip.departTime ?? ""}`.trim() : "";
  const route = trip ? `${trip.origin}-${trip.destination}` : "";
  const seats = trip
    ? trip.seats > 0
      ? `${trip.seats} seats`
      : "seat count not published"
    : "";

  switch (transition.kind) {
    case "new_offer":
      return `NEW    ${miles(transition.toMiles)} mi  ${route} ${when}  ${flight}  ${trip?.source ?? ""}  (${seats})`;
    case "price_drop":
      return `DROP   ${miles(transition.fromMiles ?? 0)} -> ${miles(transition.toMiles)} mi  ${route} ${when}  ${flight}  ${trip?.source ?? ""}  (${seats})`;
    case "threshold":
      return `TARGET best price is now ${miles(transition.toMiles)} mi`;
  }
}

export interface Digest {
  kinds: TransitionKind[];
  subject: string;
  bodyText: string;
}

export function buildDigest(
  watch: WatchRow,
  transitions: Transition[]
): Digest | undefined {
  if (transitions.length === 0) {
    return undefined;
  }

  const kinds = [...new Set(transitions.map((t) => t.kind))];
  const best = transitions.reduce((low, t) =>
    t.toMiles < low.toMiles ? t : low
  );

  const headline =
    kinds.includes("threshold")
      ? `target hit at ${miles(best.toMiles)} mi`
      : kinds.includes("price_drop")
        ? `price drop to ${miles(best.toMiles)} mi`
        : `${transitions.length} new option${transitions.length === 1 ? "" : "s"} from ${miles(best.toMiles)} mi`;

  const lines = [
    `${watch.name}: ${watch.origin} -> ${watch.destination}`,
    `${watch.start_date}..${watch.end_date}, ${watch.cabin}, ${watch.passengers} passenger${watch.passengers === 1 ? "" : "s"}`,
    "",
    ...transitions.map(describe),
    "",
    "Seat counts of \"not published\" mean the program does not report them",
    "(American, for example), not that no seats exist.",
    "",
    `http://localhost:3000/watches/${watch.id}`,
  ];

  return {
    kinds,
    subject: `[Award Watch] ${watch.name}: ${headline}`,
    bodyText: lines.join("\n"),
  };
}
