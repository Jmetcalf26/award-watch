/**
 * Phase 5 gate: create a watch, poll it twice, and prove that
 *  - the first run records history and offer state,
 *  - the second run with unchanged prices writes no new snapshot rows,
 *  - a forced price rise makes the next run see a drop and queue exactly
 *    one digest.
 *
 * Costs at most one API call; the second and third runs hit the local cache.
 * Cleans up after itself.
 */

import { db } from "../lib/db.ts";
import { runWatch } from "../lib/poll.ts";
import { deleteWatch, getWatch, insertWatch } from "../lib/queries.ts";

const id = insertWatch({
  name: "SMOKE LAX-DCA",
  origin: "LAX",
  destination: "DCA",
  start_date: "2026-11-22",
  end_date: "2026-11-22",
  cabin: "economy",
  passengers: 2,
  max_stops: null,
  depart_after: "09:00",
  depart_before: "13:00",
  arrive_after: null,
  arrive_before: null,
  sources: null,
  carriers: null,
  max_pages: 1,
  alert_on_new: 1,
  alert_drop_pct: 0.05,
  alert_threshold_miles: null,
  alert_cooldown_minutes: 0,
  poll_interval_minutes: 360,
  enabled: 1,
});

const database = db();
const count = (sql: string) =>
  (database.prepare(sql).get(id) as { n: number }).n;

try {
  const first = await runWatch(getWatch(id)!);
  console.log("run 1:", JSON.stringify(first));
  console.log(
    `  snapshots=${count("SELECT COUNT(*) n FROM snapshots WHERE watch_id = ?")}` +
      ` offers=${count("SELECT COUNT(*) n FROM offer_state WHERE watch_id = ?")}` +
      ` alerts=${count("SELECT COUNT(*) n FROM alerts WHERE watch_id = ?")}`
  );

  const second = await runWatch(getWatch(id)!);
  console.log("run 2 (nothing changed):", JSON.stringify(second));
  console.log(
    `  snapshots=${count("SELECT COUNT(*) n FROM snapshots WHERE watch_id = ?")}` +
      ` alerts=${count("SELECT COUNT(*) n FROM alerts WHERE watch_id = ?")}` +
      "   <- both should be unchanged"
  );

  // Pretend every offer used to be 40% dearer, so the next run sees a drop.
  database
    .prepare(
      "UPDATE offer_state SET last_miles = CAST(last_miles * 1.4 AS INTEGER), notified_miles = NULL WHERE watch_id = ?"
    )
    .run(id);

  const third = await runWatch(getWatch(id)!);
  console.log("run 3 (prices forced up, so now a drop):", JSON.stringify(third));

  const alerts = database
    .prepare("SELECT subject, body_text FROM alerts WHERE watch_id = ? ORDER BY id")
    .all(id) as unknown as { subject: string; body_text: string }[];

  console.log(`  alerts queued: ${alerts.length}`);
  for (const alert of alerts) {
    console.log(`  --- ${alert.subject}`);
    console.log(
      alert.body_text
        .split("\n")
        .slice(0, 6)
        .map((line) => `      ${line}`)
        .join("\n")
    );
  }

  // A repeat with no further movement must not re-alert.
  const fourth = await runWatch(getWatch(id)!);
  console.log("run 4 (no further movement):", JSON.stringify(fourth));
  console.log(
    `  total alerts=${count("SELECT COUNT(*) n FROM alerts WHERE watch_id = ?")}` +
      "   <- must not have grown"
  );
} finally {
  deleteWatch(id);
  console.log("\ncleaned up watch", id);
}
