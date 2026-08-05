"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { SearchQuery } from "@/lib/search";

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
        {hint ? (
          <span className="ml-1 font-normal text-neutral-400">{hint}</span>
        ) : null}
      </span>
      {children}
    </label>
  );
}

/**
 * `cabins` arrives as a prop rather than being imported from seats-mcp/core.
 * That package is server-external and Node-oriented, so pulling it into a
 * client bundle fails to resolve — and this keeps one source of truth.
 */
export function SearchForm({
  initial,
  cabins,
}: {
  initial?: Partial<SearchQuery>;
  cabins: readonly string[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  // Navigation happens only on submit. An onChange-driven search would spend
  // an API call per keystroke against a ~1,000/day quota.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params = new URLSearchParams();

    for (const [key, value] of data.entries()) {
      const text = String(value).trim();
      if (text) {
        params.set(key, text);
      }
    }

    setPending(true);
    router.push(`/search?${params.toString()}`);
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        <Field label="From" hint="LAX or SFO,LAX">
          <input
            name="origin"
            required
            defaultValue={initial?.origin ?? ""}
            placeholder="LAX"
            className={`${FIELD} uppercase`}
          />
        </Field>
        <Field label="To">
          <input
            name="destination"
            required
            defaultValue={initial?.destination ?? ""}
            placeholder="DCA"
            className={`${FIELD} uppercase`}
          />
        </Field>
        <Field label="Earliest date">
          <input
            type="date"
            name="startDate"
            required
            defaultValue={initial?.startDate ?? ""}
            className={FIELD}
          />
        </Field>
        <Field label="Latest date" hint="optional">
          <input
            type="date"
            name="endDate"
            defaultValue={initial?.endDate ?? ""}
            className={FIELD}
          />
        </Field>
        <Field label="Cabin">
          <select
            name="cabin"
            defaultValue={initial?.cabin ?? "economy"}
            className={FIELD}
          >
            {cabins.map((cabin) => (
              <option key={cabin} value={cabin}>
                {cabin}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Min seats" hint="passengers">
          <input
            type="number"
            name="minSeats"
            min={1}
            max={9}
            defaultValue={initial?.minSeats ?? 1}
            className={FIELD}
          />
        </Field>

        <Field label="Depart after">
          <input
            type="time"
            name="departAfter"
            defaultValue={initial?.departAfter ?? ""}
            className={FIELD}
          />
        </Field>
        <Field label="Depart before">
          <input
            type="time"
            name="departBefore"
            defaultValue={initial?.departBefore ?? ""}
            className={FIELD}
          />
        </Field>
        <Field label="Arrive after">
          <input
            type="time"
            name="arriveAfter"
            defaultValue={initial?.arriveAfter ?? ""}
            className={FIELD}
          />
        </Field>
        <Field label="Arrive by">
          <input
            type="time"
            name="arriveBefore"
            defaultValue={initial?.arriveBefore ?? ""}
            className={FIELD}
          />
        </Field>
        <Field label="Max stops" hint="any">
          <select
            name="maxStops"
            defaultValue={initial?.maxStops ?? ""}
            className={FIELD}
          >
            <option value="">any</option>
            <option value="0">nonstop</option>
            <option value="1">1</option>
            <option value="2">2</option>
          </select>
        </Field>
        <Field label="Pages" hint="1 API call each">
          <select
            name="maxPages"
            defaultValue={initial?.maxPages ?? 1}
            className={FIELD}
          >
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
          </select>
        </Field>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
        >
          {pending ? "Searching…" : "Search"}
        </button>
        <p className="text-xs text-neutral-500">
          Times are local to each airport. Depart-before earlier than
          depart-after wraps past midnight.
        </p>
      </div>
    </form>
  );
}
