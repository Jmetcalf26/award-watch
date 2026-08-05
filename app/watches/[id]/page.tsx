import Link from "next/link";
import { notFound } from "next/navigation";

import { parseOfferKey } from "@/lib/offerKey";
import { currentOffers, getWatch, priceHistory } from "@/lib/queries";
import { dailyCallCost } from "@/lib/watch";
import { HistoryChart } from "./HistoryChart";
import { WatchControls } from "./WatchControls";

export const dynamic = "force-dynamic";

function miles(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : value.toLocaleString("en-US");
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/" className="text-xs text-neutral-500 hover:underline">
            ← Dashboard
          </Link>
          <h1 className="mt-1 text-xl font-semibold tracking-tight">{watch.name}</h1>
          <p className="numeric mt-1 text-sm text-neutral-500">
            {watch.origin} → {watch.destination} · {watch.start_date}
            {watch.end_date !== watch.start_date ? `..${watch.end_date}` : ""} ·{" "}
            {watch.cabin} · {watch.passengers} passenger
            {watch.passengers === 1 ? "" : "s"}
          </p>
        </div>
        <WatchControls id={watch.id} enabled={watch.enabled === 1} />
      </div>

      {watch.last_error ? (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          Last run failed after {watch.consecutive_errors} attempt
          {watch.consecutive_errors === 1 ? "" : "s"}: {watch.last_error}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Current best" value={`${miles(best?.last_miles ?? null)} mi`} />
        <Stat label="Options available" value={String(offers.length)} />
        <Stat
          label="Scheduled cost"
          value={`${dailyCallCost(watch.poll_interval_minutes, watch.max_pages)} calls/day`}
        />
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Current options</h2>
        {offers.length === 0 ? (
          <p className="rounded-lg border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700">
            Nothing recorded yet. Use “Run now” to take the first reading.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-neutral-100 text-left dark:bg-neutral-900">
                <tr>
                  <th className="px-3 py-2 font-medium text-neutral-500">Date</th>
                  <th className="px-3 py-2 font-medium text-neutral-500">Flights</th>
                  <th className="px-3 py-2 font-medium text-neutral-500">Program</th>
                  <th className="px-3 py-2 text-right font-medium text-neutral-500">Miles</th>
                  <th className="px-3 py-2 text-right font-medium text-neutral-500">Best seen</th>
                  <th className="px-3 py-2 text-right font-medium text-neutral-500">Seats</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => {
                  const parsed = parseOfferKey(offer.offer_key);
                  return (
                    <tr
                      key={offer.offer_key}
                      className="border-t border-neutral-200 dark:border-neutral-800"
                    >
                      <td className="numeric px-3 py-2">{parsed.date}</td>
                      <td className="numeric px-3 py-2">
                        {parsed.flightNumbers.join(" › ") || "—"}
                      </td>
                      <td className="px-3 py-2">{parsed.source}</td>
                      <td className="numeric px-3 py-2 text-right font-medium">
                        {miles(offer.last_miles)}
                      </td>
                      <td className="numeric px-3 py-2 text-right text-neutral-500">
                        {miles(offer.best_miles)}
                      </td>
                      <td className="numeric px-3 py-2 text-right">
                        {offer.last_seats > 0 ? (
                          offer.last_seats
                        ) : (
                          <span
                            className="text-neutral-400"
                            title="This program does not publish seat counts"
                          >
                            ?
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">
          Cheapest price over time
          {history.length > 0 ? (
            <span className="ml-2 font-normal text-neutral-500">
              {history.length} observation{history.length === 1 ? "" : "s"}
            </span>
          ) : null}
        </h2>
        <HistoryChart
          points={history.map((point) => ({
            observedAt: point.observed_at,
            miles: point.miles as number,
          }))}
        />
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="numeric mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}
