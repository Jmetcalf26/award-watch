import Link from "next/link";

import { env } from "@/lib/env";
import { sparklineSeries, watchSummaries } from "@/lib/queries";
import { chatSpendToday, quotaToday } from "@/lib/usage";
import { dailyCallCost } from "@/lib/watch";
import { Sparkline } from "./watches/[id]/HistoryChart";

export const dynamic = "force-dynamic";

function miles(value: number | null): string {
  return value === null ? "—" : value.toLocaleString("en-US");
}

function ago(iso: string | null): string {
  if (!iso) return "never";
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export default function DashboardPage() {
  const watches = watchSummaries();
  const quota = quotaToday();
  const chat = chatSpendToday();
  const spent = quota.total;
  const budget = env().POLL_DAILY_BUDGET;
  const scheduled = watches
    .filter((watch) => watch.enabled)
    .reduce(
      (total, watch) =>
        total + dailyCallCost(watch.poll_interval_minutes, watch.max_pages),
      0
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-neutral-500">
            {watches.length === 0
              ? "No watches yet."
              : `${watches.length} watch${watches.length === 1 ? "" : "es"}, ${watches.filter((w) => w.enabled).length} active.`}
          </p>
        </div>
        <Link
          href="/watches/new"
          className="rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
        >
          New watch
        </Link>
      </div>

      <section className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">API quota</h2>
          <p className="numeric text-sm text-neutral-500">
            {spent} calls today · budget {budget}
          </p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
          <div
            className={`h-full rounded-full ${spent / budget > 0.8 ? "bg-amber-500" : "bg-emerald-500"}`}
            style={{ width: `${Math.min(100, (spent / budget) * 100)}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-neutral-500">
          {quota.bySource.length > 0
            ? `${quota.bySource.map((s) => `${s.source} ${s.calls}`).join(", ")}. `
            : ""}
          Active watches commit about {scheduled} calls/day against a partner
          quota of roughly 1,000; the {budget}-call budget caps scheduled
          polling only.{" "}
          {chat.turns > 0
            ? `Claude spend today $${chat.costUsd.toFixed(2)} over ${chat.turns} turn${chat.turns === 1 ? "" : "s"}. `
            : ""}
          <Link href="/activity" className="underline">
            Activity
          </Link>{" "}
          has the detail.
        </p>
      </section>

      {watches.length === 0 ? (
        <div className="rounded-lg border border-dashed border-neutral-300 p-8 text-center dark:border-neutral-700">
          <p className="text-sm text-neutral-500">
            Create a watch to start collecting price history. The API has none
            of its own, so the record begins the day you start watching.
          </p>
          <Link
            href="/watches/new"
            className="mt-3 inline-block text-sm font-medium underline"
          >
            Create your first watch
          </Link>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {watches.map((watch) => (
            <li
              key={watch.id}
              className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Link
                    href={`/watches/${watch.id}`}
                    className="font-medium hover:underline"
                  >
                    {watch.name}
                  </Link>
                  <p className="numeric mt-0.5 text-xs text-neutral-500">
                    {watch.origin} → {watch.destination} · {watch.start_date}
                    {watch.end_date !== watch.start_date ? `..${watch.end_date}` : ""} ·{" "}
                    {watch.cabin} · {watch.passengers} pax
                  </p>
                </div>
                {watch.enabled ? null : (
                  <span className="rounded bg-neutral-200 px-1.5 py-0.5 text-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                    paused
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
                <p className="numeric text-2xl font-semibold">
                  {miles(watch.best_miles)}
                  <span className="ml-1 text-xs font-normal text-neutral-500">mi</span>
                </p>
                {watch.best_ever_miles !== null &&
                watch.best_miles !== null &&
                watch.best_ever_miles < watch.best_miles ? (
                  <p className="text-xs text-neutral-500">
                    best seen {miles(watch.best_ever_miles)}
                  </p>
                ) : null}
                <p className="text-xs text-neutral-500">
                  {watch.offer_count} option{watch.offer_count === 1 ? "" : "s"}
                </p>
                <div className="ml-auto">
                  <Sparkline
                    points={sparklineSeries(watch.id).map((point) => ({
                      observedAt: point.observed_at,
                      miles: point.miles as number,
                    }))}
                  />
                </div>
              </div>

              <p className="mt-2 text-xs text-neutral-500">
                checked {ago(watch.last_polled_at)}
                {watch.last_error ? (
                  <span className="ml-2 text-red-600 dark:text-red-400">
                    last run failed
                  </span>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
