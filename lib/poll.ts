/**
 * Running one watch: search, diff against stored state, record history, and
 * queue a digest if anything genuinely changed.
 *
 * Shared verbatim by the systemd poller and the "Run now" button, so both
 * debit the same ledger and cannot drift.
 */

import { filterItineraries, type CollectedTrip } from "seats-mcp/core";

import { collectTripsCached } from "./apiCache.ts";
import { buildDigest, evaluateTransitions } from "./alerts.ts";
import { db, nowIso, transaction } from "./db.ts";
import { offerKey } from "./offerKey.ts";
import {
  finishPoll,
  offerStates,
  recordWatchOutcome,
  startPoll,
  watchState,
  type WatchRow,
} from "./queries.ts";
import { watchCollectOptions, watchFilter } from "./watch.ts";

export interface PollOutcome {
  status: "ok" | "error";
  apiCalls: number;
  scanned: number;
  matches: number;
  newOffers: number;
  priceDrops: number;
  vanished: number;
  alertQueued: boolean;
  suppressedByCooldown: boolean;
  error?: string;
}

export async function runWatch(watch: WatchRow): Promise<PollOutcome> {
  const pollId = startPoll(watch.id);
  const now = new Date();
  const observedAt = nowIso();

  let trips: CollectedTrip[];
  let apiCalls = 0;
  let scanned = 0;

  try {
    const collected = await collectTripsCached(watchCollectOptions(watch), {
      source: "poll",
      watchId: watch.id,
    });
    apiCalls = collected.apiCalls;
    scanned = collected.result.scanned;
    trips = [...filterItineraries(collected.result.items, watchFilter(watch)).matches];
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    finishPoll(pollId, { status: "error", error: message });
    recordWatchOutcome(watch.id, message);
    return {
      status: "error",
      apiCalls: 0,
      scanned: 0,
      matches: 0,
      newOffers: 0,
      priceDrops: 0,
      vanished: 0,
      alertQueued: false,
      suppressedByCooldown: false,
      error: message,
    };
  }

  // Cheapest wins when the same offer appears twice in one page.
  const current = new Map<string, CollectedTrip>();
  for (const trip of trips) {
    const key = offerKey(trip);
    const existing = current.get(key);
    if (!existing || trip.miles < existing.miles) {
      current.set(key, trip);
    }
  }

  const prior = offerStates(watch.id);
  const priorWatchState = watchState(watch.id);

  const evaluation = evaluateTransitions({
    watch,
    prior,
    current,
    priorWatchState,
    now,
  });

  const digest =
    evaluation.withinCooldown || evaluation.transitions.length === 0
      ? undefined
      : buildDigest(watch, evaluation.transitions);

  let vanished = 0;

  transaction((database) => {
    const insertSnapshot = database.prepare(
      `INSERT INTO snapshots (
         watch_id, poll_id, observed_at, offer_key, date, source, cabin,
         flight_numbers, miles, taxes, taxes_currency, seats, stops,
         duration_minutes, depart_time, arrive_time, availability_id
       ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    );

    const upsertOffer = database.prepare(
      `INSERT INTO offer_state (
         watch_id, offer_key, first_seen_at, last_seen_at, last_miles,
         best_miles, last_seats, present, notified_new_at, notified_miles, notified_at
       ) VALUES (?,?,?,?,?,?,?,1,?,?,?)
       ON CONFLICT(watch_id, offer_key) DO UPDATE SET
         last_seen_at = excluded.last_seen_at,
         last_miles = excluded.last_miles,
         best_miles = MIN(offer_state.best_miles, excluded.best_miles),
         last_seats = excluded.last_seats,
         present = 1,
         notified_new_at = COALESCE(offer_state.notified_new_at, excluded.notified_new_at),
         notified_miles = excluded.notified_miles,
         notified_at = excluded.notified_at`
    );

    // Which offers this poll is reporting on, so notified_miles advances only
    // for those. Suppressed digests still advance state; the next email then
    // reports the net move rather than replaying history.
    const reported = new Map<string, number>();
    for (const transition of evaluation.transitions) {
      if (transition.offerKey) {
        reported.set(transition.offerKey, transition.toMiles);
      }
    }

    for (const [key, trip] of current) {
      const before = prior.get(key);
      const changed =
        !before || before.last_miles !== trip.miles || before.last_seats !== trip.seats;

      // Change-log, not a full snapshot every poll: award prices are step
      // functions, so this reconstructs the series exactly at a fraction of
      // the rows. `polls` still records every run.
      if (changed) {
        insertSnapshot.run(
          watch.id,
          pollId,
          observedAt,
          key,
          trip.date,
          trip.source,
          trip.cabin,
          trip.flightNumbers.join(">"),
          trip.miles,
          trip.taxes ?? null,
          trip.taxesCurrency ?? null,
          trip.seats,
          trip.stops,
          trip.durationMinutes ?? null,
          trip.departTime ?? null,
          trip.arriveTime ?? null,
          trip.availabilityId || null
        );
      }

      const reportedMiles = reported.get(key);
      upsertOffer.run(
        watch.id,
        key,
        before?.first_seen_at ?? observedAt,
        observedAt,
        trip.miles,
        trip.miles,
        trip.seats,
        before?.notified_new_at ?? (reported.has(key) ? observedAt : null),
        reportedMiles ?? before?.notified_miles ?? null,
        reportedMiles !== undefined ? observedAt : (before?.notified_at ?? null)
      );
    }

    // Tombstone offers that were present last time and are now gone.
    const markGone = database.prepare(
      "UPDATE offer_state SET present = 0 WHERE watch_id = ? AND offer_key = ?"
    );
    for (const [key, before] of prior) {
      if (!current.has(key) && before.present === 1) {
        vanished += 1;
        markGone.run(watch.id, key);
        insertSnapshot.run(
          watch.id,
          pollId,
          observedAt,
          key,
          before.offer_key.split("|")[0] ?? "",
          before.offer_key.split("|")[2] ?? "",
          before.offer_key.split("|")[1] ?? "",
          "",
          null, // miles NULL marks disappearance
          null,
          null,
          0,
          null,
          null,
          null,
          null,
          null
        );
      }
    }

    const bestEntry = [...current.entries()].reduce<
      [string, CollectedTrip] | undefined
    >(
      (best, entry) => (!best || entry[1].miles < best[1].miles ? entry : best),
      undefined
    );

    database
      .prepare(
        `INSERT INTO watch_state (
           watch_id, best_miles, best_offer_key, best_ever_miles,
           threshold_latched, last_alert_at
         ) VALUES (?,?,?,?,?,?)
         ON CONFLICT(watch_id) DO UPDATE SET
           best_miles = excluded.best_miles,
           best_offer_key = excluded.best_offer_key,
           best_ever_miles = CASE
             WHEN watch_state.best_ever_miles IS NULL THEN excluded.best_ever_miles
             WHEN excluded.best_ever_miles IS NULL THEN watch_state.best_ever_miles
             ELSE MIN(watch_state.best_ever_miles, excluded.best_ever_miles)
           END,
           threshold_latched = excluded.threshold_latched,
           last_alert_at = excluded.last_alert_at`
      )
      .run(
        watch.id,
        bestEntry?.[1].miles ?? null,
        bestEntry?.[0] ?? null,
        bestEntry?.[1].miles ?? null,
        evaluation.thresholdLatched ? 1 : 0,
        digest ? observedAt : (priorWatchState?.last_alert_at ?? null)
      );

    if (digest) {
      // Written before sending. The outbox drain is what actually mails, so a
      // crash between here and delivery delays rather than drops.
      database
        .prepare(
          `INSERT INTO alerts (watch_id, poll_id, kinds, subject, body_text, created_at)
           VALUES (?,?,?,?,?,?)`
        )
        .run(
          watch.id,
          pollId,
          JSON.stringify(digest.kinds),
          digest.subject,
          digest.bodyText,
          observedAt
        );
    }
  });

  finishPoll(pollId, {
    status: "ok",
    apiCalls,
    scanned,
    matches: current.size,
  });
  recordWatchOutcome(watch.id, undefined);

  const counts = evaluation.transitions.reduce(
    (acc, t) => {
      if (t.kind === "new_offer") acc.newOffers += 1;
      if (t.kind === "price_drop") acc.priceDrops += 1;
      return acc;
    },
    { newOffers: 0, priceDrops: 0 }
  );

  return {
    status: "ok",
    apiCalls,
    scanned,
    matches: current.size,
    vanished,
    alertQueued: Boolean(digest),
    suppressedByCooldown: evaluation.withinCooldown && evaluation.transitions.length > 0,
    ...counts,
  };
}

/** Unsent alerts, oldest first, for the outbox drain. */
export function pendingAlerts(limit = 20) {
  return db()
    .prepare(
      `SELECT * FROM alerts WHERE sent_at IS NULL AND attempts < 5
       ORDER BY created_at LIMIT ?`
    )
    .all(limit) as unknown as {
    id: number;
    watch_id: number;
    subject: string;
    body_text: string;
    attempts: number;
  }[];
}
