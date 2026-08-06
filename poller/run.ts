/**
 * One pass of the scheduler. Driven by a systemd timer every 30 minutes; the
 * timer only wakes the process, and the database decides which watches are
 * actually due. That gives per-watch intervals without a timer per watch.
 *
 * Exits non-zero only on unexpected failure. A watch that errors is recorded
 * and skipped, not fatal.
 */

import { pruneApiCache } from "../lib/apiCache.ts";
import { env } from "../lib/env.ts";
import { logger } from "../lib/log.ts";
import { pruneUsage } from "../lib/usage.ts";
import { drainOutbox } from "../lib/mailer.ts";
import { runWatch } from "../lib/poll.ts";
import {
  apiCallsToday,
  dueWatches,
  finishPoll,
  pruneSnapshots,
  startPoll,
} from "../lib/queries.ts";
import { dailyCallCost } from "../lib/watch.ts";

/** Politeness gap between watches; a per-minute upstream limit is undocumented. */
const INTER_WATCH_DELAY_MS = 500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const logger_ = logger("poller");

/** Thin shim so the existing call sites keep reading as prose. */
function log(message: string): void {
  logger_.info(message);
}

async function main(): Promise<number> {
  const budget = env().POLL_DAILY_BUDGET;

  // Send anything left over from a previous run before spending new quota,
  // so an SMTP outage cannot silently bury alerts behind fresh polling.
  const drained = await drainOutbox();
  if (drained.skipped) {
    log(`outbox skipped: ${drained.reason}`);
  } else if (drained.attempted > 0) {
    log(`outbox: attempted ${drained.attempted}, sent ${drained.sent}, failed ${drained.failed}`);
  }

  const due = dueWatches();
  let spent = apiCallsToday();

  log(`${due.length} watch(es) due; ${spent}/${budget} calls used today`);

  let polled = 0;
  let errors = 0;

  for (const watch of due) {
    const cost = watch.max_pages;

    if (spent + cost > budget) {
      // Record the skip so the dashboard can show why nothing happened.
      const pollId = startPoll(watch.id);
      finishPoll(pollId, {
        status: "skipped_quota",
        error: `Would exceed the daily budget: ${spent} + ${cost} > ${budget}`,
      });
      log(`quota budget reached at ${spent}/${budget}; skipping the rest`);
      break;
    }

    const outcome = await runWatch(watch);
    spent += outcome.apiCalls;
    polled += 1;

    if (outcome.status === "error") {
      errors += 1;
      log(`watch ${watch.id} "${watch.name}" FAILED: ${outcome.error}`);
      continue;
    }

    log(
      `watch ${watch.id} "${watch.name}": ${outcome.matches} offers, ` +
        `${outcome.newOffers} new, ${outcome.priceDrops} drops, ` +
        `${outcome.vanished} gone, ${outcome.apiCalls} call(s)` +
        (outcome.alertQueued ? ", alert queued" : "") +
        (outcome.suppressedByCooldown ? ", digest suppressed by cooldown" : "")
    );

    await sleep(INTER_WATCH_DELAY_MS);
  }

  if (polled > 0) {
    const sent = await drainOutbox();
    if (!sent.skipped && sent.attempted > 0) {
      log(`sent ${sent.sent} alert(s), ${sent.failed} failed`);
    }
  }

  const pruned = pruneApiCache();
  if (pruned > 0) {
    log(`pruned ${pruned} expired cache entries`);
  }

  const aged = pruneSnapshots();
  if (aged > 0) {
    log(`pruned ${aged} snapshot rows older than 18 months`);
  }

  const oldUsage = pruneUsage();
  if (oldUsage > 0) {
    log(`pruned ${oldUsage} usage rows older than 90 days`);
  }

  const committed = due.reduce(
    (total, watch) =>
      total + dailyCallCost(watch.poll_interval_minutes, watch.max_pages),
    0
  );
  log(
    `done: polled ${polled}, errors ${errors}, ${spent}/${budget} calls used` +
      (committed > 0 ? ` (due watches commit ~${committed}/day)` : "")
  );

  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  log(`poller crashed: ${error instanceof Error ? error.stack : String(error)}`);
  process.exitCode = 1;
}
