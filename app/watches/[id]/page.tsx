import Link from "next/link";
import { notFound } from "next/navigation";

import { parseOfferKey } from "@/lib/offerKey";
import { currentOffers, getWatch, priceHistory } from "@/lib/queries";
import { dailyCallCost } from "@/lib/watch";
import {
  Badge,
  EmptyState,
  Note,
  Route,
  SectionTitle,
  Seats,
  Stat,
  TableFrame,
} from "@/app/ui/primitives";
import { HistoryChart } from "./HistoryChart";
import { WatchControls } from "./WatchControls";

export const dynamic = "force-dynamic";

function miles(value: number | null | undefined): string {
  return value === null || value === undefined
    ? "—"
    : value.toLocaleString("en-US");
}

export async function generateMetadata(props: PageProps<"/watches/[id]">) {
  const { id } = await props.params;
  const watch = getWatch(Number(id));
  return { title: watch?.name ?? "Watch" };
}

export default async function WatchPage(props: PageProps<"/watches/[id]">) {
  const { id } = await props.params;
  const watchId = Number(id);
  if (!Number.isInteger(watchId)) {
    notFound();
  }

  const watch = getWatch(watchId);
  if (!watch) {
    notFound();
  }

  const offers = currentOffers(watchId);
  const history = priceHistory(watchId);
  const best = offers[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs text-subtle transition-colors hover:text-ink"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
            Dashboard
          </Link>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight">
            {watch.name}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Route from={watch.origin} to={watch.destination} />
            <span className="numeric text-sm text-muted">
              {watch.start_date}
              {watch.end_date !== watch.start_date
                ? ` – ${watch.end_date}`
                : ""}
            </span>
            <Badge>{watch.cabin}</Badge>
            <Badge>
              {watch.passengers} passenger{watch.passengers === 1 ? "" : "s"}
            </Badge>
            {watch.enabled ? (
              <Badge tone="good">active</Badge>
            ) : (
              <Badge tone="warn">paused</Badge>
            )}
          </div>
        </div>
        <WatchControls id={watch.id} enabled={watch.enabled === 1} />
      </div>

      {watch.last_error ? (
        <Note
          tone="bad"
          title={`Last run failed after ${watch.consecutive_errors} attempt${
            watch.consecutive_errors === 1 ? "" : "s"
          }`}
        >
          {watch.last_error}
        </Note>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Current best"
          value={miles(best?.last_miles ?? null)}
          unit="mi"
          tone="accent"
        />
        <Stat
          label="Options available"
          value={String(offers.length)}
          detail={`${history.length} observation${history.length === 1 ? "" : "s"} recorded`}
        />
        <Stat
          label="Scheduled cost"
          value={String(
            dailyCallCost(watch.poll_interval_minutes, watch.max_pages)
          )}
          unit="calls/day"
          detail={`every ${watch.poll_interval_minutes} minutes, ${watch.max_pages} page${
            watch.max_pages === 1 ? "" : "s"
          }`}
        />
      </div>

      <section>
        <SectionTitle
          aside={
            history.length > 0
              ? "an award price holds until it changes, so the line steps"
              : undefined
          }
        >
          Cheapest price over time
        </SectionTitle>
        <HistoryChart
          points={history.map((point) => ({
            observedAt: point.observed_at,
            miles: point.miles as number,
          }))}
        />
      </section>

      <section>
        <SectionTitle
          aside={offers.length > 0 ? `${offers.length} tracked` : undefined}
        >
          Current options
        </SectionTitle>
        {offers.length === 0 ? (
          <EmptyState title="Nothing recorded yet">
            Use “Run now” to take the first reading, or wait for the next
            scheduled check.
          </EmptyState>
        ) : (
          <TableFrame>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Flights</th>
                  <th>Program</th>
                  <th className="align-right">Miles</th>
                  <th className="align-right">Best seen</th>
                  <th className="align-right">Seats</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => {
                  const parsed = parseOfferKey(offer.offer_key);
                  const atBest =
                    offer.best_miles !== null &&
                    offer.last_miles !== null &&
                    offer.last_miles <= offer.best_miles;
                  return (
                    <tr key={offer.offer_key}>
                      <td className="numeric whitespace-nowrap">
                        {parsed.date}
                      </td>
                      <td className="numeric whitespace-nowrap">
                        {parsed.flightNumbers.join(" › ") || "—"}
                      </td>
                      <td className="text-muted">{parsed.source}</td>
                      <td className="numeric align-right font-semibold">
                        {miles(offer.last_miles)}
                        {atBest ? (
                          <span className="ml-1.5 text-[0.6875rem] font-medium text-good">
                            best
                          </span>
                        ) : null}
                      </td>
                      <td className="numeric align-right text-muted">
                        {miles(offer.best_miles)}
                      </td>
                      <td className="numeric align-right">
                        <Seats count={offer.last_seats} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableFrame>
        )}
      </section>
    </div>
  );
}
