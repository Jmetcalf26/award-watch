"use client";

import { useActionState } from "react";

import { createWatch, type ActionResult } from "@/app/actions/watches";

const FIELD =
  "w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm " +
  "focus:border-neutral-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900";
const LABEL = "block text-xs font-medium text-neutral-500 dark:text-neutral-400";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className={LABEL}>
        {label}
        {hint ? <span className="ml-1 font-normal text-neutral-400">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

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
      {state?.error ? (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {state.error}
        </p>
      ) : null}

      <section className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="mb-3 text-sm font-semibold">Route</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Name" hint="optional">
            <input name="name" placeholder="Thanksgiving return" className={FIELD} />
          </Field>
          <Field label="From">
            <input name="origin" required placeholder="LAX" className={`${FIELD} uppercase`} />
          </Field>
          <Field label="To">
            <input name="destination" required placeholder="DCA" className={`${FIELD} uppercase`} />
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

      <section className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="mb-3 text-sm font-semibold">Time windows</h2>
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
        <p className="mt-2 text-xs text-neutral-500">
          Local to each airport. Depart-before earlier than depart-after wraps past midnight.
        </p>
      </section>

      <section className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="mb-3 text-sm font-semibold">Alerts and schedule</h2>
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

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
      >
        {pending ? "Saving…" : "Create watch"}
      </button>
    </form>
  );
}
