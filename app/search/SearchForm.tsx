"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { SearchQuery } from "@/lib/search";
import { Button, Field, FIELD } from "@/app/ui/primitives";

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

  // Any filter set on load means the user was using them; keep them visible.
  const filtersUsed = Boolean(
    initial?.departAfter ||
      initial?.departBefore ||
      initial?.arriveAfter ||
      initial?.arriveBefore ||
      initial?.maxStops !== undefined ||
      (initial?.minSeats ?? 1) > 1 ||
      (initial?.maxPages ?? 1) > 1
  );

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
      className="rounded-xl border border-line bg-card p-4 shadow-card"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_1fr_auto]">
        <Field label="From" hint="LAX or SFO,LAX">
          <input
            name="origin"
            required
            defaultValue={initial?.origin ?? ""}
            placeholder="LAX"
            autoComplete="off"
            spellCheck={false}
            className={`${FIELD} iata uppercase`}
          />
        </Field>
        <Field label="To">
          <input
            name="destination"
            required
            defaultValue={initial?.destination ?? ""}
            placeholder="DCA"
            autoComplete="off"
            spellCheck={false}
            className={`${FIELD} iata uppercase`}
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
        <div className="flex items-end">
          <Button
            type="submit"
            variant="primary"
            disabled={pending}
            className="w-full lg:w-auto"
          >
            {pending ? "Searching…" : "Search"}
          </Button>
        </div>
      </div>

      <details open={filtersUsed} className="group mt-3 border-t border-line pt-3">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-ink">
          <svg
            viewBox="0 0 24 24"
            className="size-3.5 transition-transform group-open:rotate-90"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
          Time windows and filters
        </summary>

        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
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

        <p className="mt-2.5 text-xs text-subtle">
          Times are local to each airport. A depart-before earlier than
          depart-after wraps past midnight.
        </p>
      </details>
    </form>
  );
}
