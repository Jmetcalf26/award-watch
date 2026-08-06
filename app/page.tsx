import Link from "next/link";

import { env } from "@/lib/env";
import { sparklineSeries, watchSummaries } from "@/lib/queries";
import { chatSpendToday, quotaToday } from "@/lib/usage";
import { dailyCallCost } from "@/lib/watch";
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  PageHeader,
  Route,
} from "./ui/primitives";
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
  const active = watches.filter((watch) => watch.enabled);
  const scheduled = active.reduce(
    (total, watch) =>
      total + dailyCallCost(watch.poll_interval_minutes, watch.max_pages),
    0
  );
  const pct = Math.min(100, budget === 0 ? 0 : (spent / budget) * 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        lede={
          watches.length === 0
            ? "No watches yet. A watch checks a route on a schedule, emails you when something changes, and builds the price history the API does not provide."
            : `${watches.length} watch${watches.length === 1 ? "" : "es"}, ${active.length} active, committing about ${scheduled} calls a day.`
        }
        actions={
          <>
            <ButtonLink href="/search">Search</ButtonLink>
            <ButtonLink href="/watches/new" variant="primary">
              New watch
            </ButtonLink>
          </>
        }
      />

      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="eyebrow">Seats.aero quota today</h2>
          <p className="numeric text-sm">
            <span className="font-semibold">{spent}</span>
            <span className="text-subtle"> / {budget} scheduled budget</span>
          </p>
        </div>

        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-inset">
          <div
            className={`h-full rounded-full transition-[width] ${
              pct > 80 ? "bg-warn" : "bg-accent"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {quota.bySource.length > 0 ? (
            quota.bySource.map((source) => (
              <Badge key={source.source}>
                {source.source} {source.calls}
              </Badge>
            ))
          ) : (
            <Badge>no calls yet</Badge>
          )}
          {chat.turns > 0 ? (
            <Badge tone="info">Claude ${chat.costUsd.toFixed(2)}</Badge>
          ) : null}
          <p className="ml-auto text-xs text-subtle">
            Budget caps scheduled polling only.{" "}
            <Link href="/activity" className="underline underline-offset-2">
              Activity
            </Link>{" "}
            has the detail.
          </p>
        </div>
      </Card>

      {watches.length === 0 ? (
        <EmptyState
          title="No watches yet"
          action={
            <ButtonLink href="/watches/new" variant="primary">
              Create your first watch
            </ButtonLink>
          }
        >
          The API returns only current state, with no history of its own. The
          record begins the day you start watching.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {watches.map((watch) => {
            const improved =
              watch.best_ever_miles !== null &&
              watch.best_miles !== null &&
              watch.best_ever_miles < watch.best_miles;

            return (
              <li key={watch.id}>
                <Link
                  href={`/watches/${watch.id}`}
                  className="group block h-full rounded-xl border border-line bg-card p-4 shadow-card transition-colors hover:border-line-strong hover:bg-sunken"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium group-hover:underline">
                        {watch.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <Route
                          from={watch.origin}
                          to={watch.destination}
                          size="sm"
                        />
                        <span className="numeric text-xs text-muted">
                          {watch.start_date}
                          {watch.end_date !== watch.start_date
                            ? ` – ${watch.end_date}`
                            : ""}
                        </span>
                        <Badge>{watch.cabin}</Badge>
                        <Badge>{watch.passengers} pax</Badge>
                      </div>
                    </div>
                    {watch.enabled ? null : <Badge tone="warn">paused</Badge>}
                  </div>

                  <div className="mt-4 flex items-end justify-between gap-4">
                    <div>
                      <p className="numeric text-3xl leading-none font-semibold tracking-tight">
                        {miles(watch.best_miles)}
                        <span className="ml-1 text-xs font-normal text-subtle">
                          mi
                        </span>
                      </p>
                      <p className="mt-1.5 text-xs text-muted">
                        {watch.offer_count} option
                        {watch.offer_count === 1 ? "" : "s"}
                        {improved ? (
                          <>
                            {" · "}
                            <span className="text-good">
                              best seen {miles(watch.best_ever_miles)}
                            </span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <Sparkline
                      points={sparklineSeries(watch.id).map((point) => ({
                        observedAt: point.observed_at,
                        miles: point.miles as number,
                      }))}
                    />
                  </div>

                  <p className="mt-3 flex items-center gap-2 border-t border-line pt-2.5 text-xs text-subtle">
                    checked {ago(watch.last_polled_at)}
                    {watch.last_error ? (
                      <Badge tone="bad">last run failed</Badge>
                    ) : null}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
