"use client";

import { useActionState } from "react";

import { createWatch, type ActionResult } from "@/app/actions/watches";
import { Button, Field, FIELD, Note } from "@/app/ui/primitives";

const INTERVALS = [
  { minutes: 60, label: "hourly" },
  { minutes: 180, label: "every 3 hours" },
  { minutes: 360, label: "every 6 hours" },
  { minutes: 720, label: "twice a day" },
  { minutes: 1440, label: "daily" },
];

export function WatchForm({ cabins }: { cabins: readonly string[] }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(
    async (_previous, data) => createWatch(data),
    null
  );

  return (
    <form action={action} className="space-y-6">
      {state?.error ? <Note tone="bad">{state.error}</Note> : null}

      <section className="rounded-xl border border-line bg-card p-4 shadow-card">
        <h2 className="eyebrow mb-3">Route</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Name" hint="optional">
            <input name="name" placeholder="Thanksgiving return" className={FIELD} />
          </Field>
          <Field label="From">
            <input name="origin" required placeholder="LAX" className={`${FIELD} iata uppercase`} />
          </Field>
          <Field label="To">
            <input name="destination" required placeholder="DCA" className={`${FIELD} iata uppercase`} />
          </Field>
          <Field label="Cabin">
            <select name="cabin" defaultValue="economy" className={FIELD}>
              {cabins.map((cabin) => (
                <option key={cabin} value={cabin}>
                  {cabin}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Earliest date">
            <input type="date" name="startDate" required className={FIELD} />
          </Field>
          <Field label="Latest date" hint="optional">
            <input type="date" name="endDate" className={FIELD} />
          </Field>
          <Field label="Passengers" hint="min seats">
            <input type="number" name="passengers" min={1} max={9} defaultValue={1} className={FIELD} />
          </Field>
          <Field label="Max stops" hint="any">
            <select name="maxStops" defaultValue="" className={FIELD}>
              <option value="">any</option>
              <option value="0">nonstop</option>
              <option value="1">1</option>
              <option value="2">2</option>
            </select>
          </Field>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-card p-4 shadow-card">
        <h2 className="eyebrow mb-3">Time windows</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Depart after">
            <input type="time" name="departAfter" className={FIELD} />
          </Field>
          <Field label="Depart before">
            <input type="time" name="departBefore" className={FIELD} />
          </Field>
          <Field label="Arrive after">
            <input type="time" name="arriveAfter" className={FIELD} />
          </Field>
          <Field label="Arrive by">
            <input type="time" name="arriveBefore" className={FIELD} />
          </Field>
        </div>
        <p className="mt-2 text-xs text-subtle">
          Local to each airport. Depart-before earlier than depart-after wraps past midnight.
        </p>
      </section>

      <section className="rounded-xl border border-line bg-card p-4 shadow-card">
        <h2 className="eyebrow mb-3">Alerts and schedule</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Check" hint="1 call per page">
            <select name="pollIntervalMinutes" defaultValue={360} className={FIELD}>
              {INTERVALS.map((interval) => (
                <option key={interval.minutes} value={interval.minutes}>
                  {interval.label} — {Math.round(1440 / interval.minutes)} calls/day
                </option>
              ))}
            </select>
          </Field>
          <Field label="Pages per check">
            <select name="maxPages" defaultValue={1} className={FIELD}>
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
            </select>
          </Field>
          <Field label="Alert on drop of" hint="%">
            <input type="number" name="alertDropPct" min={0} max={90} defaultValue={5} className={FIELD} />
          </Field>
          <Field label="Alert below" hint="miles, optional">
            <input type="number" name="alertThresholdMiles" min={0} placeholder="25000" className={FIELD} />
          </Field>
          <Field label="Quiet period" hint="minutes">
            <input type="number" name="alertCooldownMinutes" min={0} defaultValue={180} className={FIELD} />
          </Field>
          <Field label="Programs" hint="all">
            <input name="sources" placeholder="alaska,american" className={FIELD} />
          </Field>
          <label className="flex items-end gap-2 pb-1.5 text-sm">
            <input type="checkbox" name="alertOnNew" defaultChecked className="size-4" />
            <span>Alert on new options</span>
          </label>
        </div>
      </section>

      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Saving…" : "Create watch"}
      </Button>
    </form>
  );
}
