import Link from "next/link";

import { env } from "@/lib/env";
import { usageByDay } from "@/lib/queries";
import {
  chatSpendToday,
  quotaToday,
  recentApiCalls,
  recentChatTurns,
} from "@/lib/usage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Activity · Award Watch" };

function ago(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

const SOURCE_STYLE: Record<string, string> = {
  poll: "text-sky-700 dark:text-sky-400",
  search: "text-emerald-700 dark:text-emerald-400",
  chat: "text-violet-700 dark:text-violet-400",
  manual: "text-neutral-600 dark:text-neutral-400",
};

export default function ActivityPage() {
  const quota = quotaToday();
  const chat = chatSpendToday();
  const calls = recentApiCalls(40);
  const turns = recentChatTurns(15);
  const daily = usageByDay(7);
  const budget = env().POLL_DAILY_BUDGET;

  const hitRate =
    quota.requests > 0 ? Math.round((quota.cacheHits / quota.requests) * 100) : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Activity</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Everything that reached an upstream API today, tagged by what caused
          it. Live logs:{" "}
          <code className="text-xs">
            journalctl --user -u award-watch-poll -f
          </code>
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Seats.aero calls today"
          value={String(quota.total)}
          detail={
            quota.bySource.length > 0
              ? quota.bySource.map((s) => `${s.source} ${s.calls}`).join(" · ")
              : "none yet"
          }
        />
        <Stat
          label="Cache hit rate"
          value={hitRate === null ? "—" : `${hitRate}%`}
          detail={`${quota.cacheHits} of ${quota.requests} requests served locally`}
        />
        <Stat
          label="Claude spend today"
          value={`$${chat.costUsd.toFixed(2)}`}
          detail={`${chat.turns} turn${chat.turns === 1 ? "" : "s"}`}
        />
      </div>

      <p className="text-xs text-neutral-500">
        The scheduled budget is {budget} calls/day, but that ceiling only gates
        polling — interactive searches and chat spend from the same ~1,000/day
        partner quota and are counted here, not against it.
      </p>

      {daily.length > 0 ? (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Scheduled polling, last 7 days</h2>
          <ul className="numeric flex flex-wrap gap-3 text-sm text-neutral-500">
            {daily.map((day) => (
              <li key={day.day}>
                {day.day}: <strong className="text-neutral-900 dark:text-neutral-100">{day.calls ?? 0}</strong>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="mb-2 text-sm font-semibold">Chat turns</h2>
        {turns.length === 0 ? (
          <p className="rounded-lg border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700">
            No chat turns recorded. <Link href="/chat" className="underline">Ask something</Link>.
          </p>
        ) : (
          <ul className="space-y-2">
            {turns.map((turn) => {
              const tools = JSON.parse(turn.tools) as string[];
              return (
                <li
                  key={turn.id}
                  className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium">{turn.question}</p>
                    <p className="numeric text-xs text-neutral-500">
                      {ago(turn.started_at)} ago
                    </p>
                  </div>
                  <p className="numeric mt-1 text-xs text-neutral-500">
                    ${turn.cost_usd.toFixed(4)} · {turn.input_tokens.toLocaleString("en-US")} in
                    {turn.cache_read_tokens > 0
                      ? ` (${turn.cache_read_tokens.toLocaleString("en-US")} cached)`
                      : ""}
                    {" / "}
                    {turn.output_tokens.toLocaleString("en-US")} out ·{" "}
                    {turn.iterations} step{turn.iterations === 1 ? "" : "s"} ·{" "}
                    {turn.api_calls} seats.aero call{turn.api_calls === 1 ? "" : "s"} ·{" "}
                    {turn.duration_ms === null ? "—" : `${(turn.duration_ms / 1000).toFixed(1)}s`}
                    {turn.status !== "ok" ? (
                      <span className="ml-2 text-red-600 dark:text-red-400">{turn.status}</span>
                    ) : null}
                  </p>
                  {tools.length > 0 ? (
                    <p className="mt-1 text-xs text-neutral-500">tools: {tools.join(" · ")}</p>
                  ) : null}
                  {turn.error ? (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">{turn.error}</p>
                  ) : null}
                  {turn.reply ? (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-neutral-500">reply</summary>
                      <pre className="mt-1 overflow-x-auto rounded bg-neutral-100 p-2 text-xs whitespace-pre-wrap dark:bg-neutral-950">
                        {turn.reply}
                      </pre>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Upstream calls</h2>
        {calls.length === 0 ? (
          <p className="rounded-lg border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700">
            Nothing recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-neutral-100 text-left dark:bg-neutral-900">
                <tr>
                  <th className="px-3 py-2 font-medium text-neutral-500">When</th>
                  <th className="px-3 py-2 font-medium text-neutral-500">Source</th>
                  <th className="px-3 py-2 font-medium text-neutral-500">Route</th>
                  <th className="px-3 py-2 font-medium text-neutral-500">Kind</th>
                  <th className="px-3 py-2 text-right font-medium text-neutral-500">Calls</th>
                  <th className="px-3 py-2 text-right font-medium text-neutral-500">Scanned</th>
                  <th className="px-3 py-2 text-right font-medium text-neutral-500">Time</th>
                </tr>
              </thead>
              <tbody>
                {calls.map((call, index) => (
                  <tr
                    key={`${call.occurred_at}-${index}`}
                    className="border-t border-neutral-200 dark:border-neutral-800"
                  >
                    <td className="numeric px-3 py-2 whitespace-nowrap text-neutral-500">
                      {ago(call.occurred_at)} ago
                    </td>
                    <td className={`px-3 py-2 ${SOURCE_STYLE[call.source] ?? ""}`}>
                      {call.source}
                    </td>
                    <td className="numeric px-3 py-2 whitespace-nowrap">{call.route ?? "—"}</td>
                    <td className="px-3 py-2 text-neutral-500">{call.kind}</td>
                    <td className="numeric px-3 py-2 text-right">
                      {call.cache_hit ? (
                        <span className="text-emerald-700 dark:text-emerald-500">cached</span>
                      ) : (
                        call.calls
                      )}
                    </td>
                    <td className="numeric px-3 py-2 text-right text-neutral-500">
                      {call.scanned ?? "—"}
                    </td>
                    <td className="numeric px-3 py-2 text-right text-neutral-500">
                      {call.duration_ms === null ? "—" : `${call.duration_ms}ms`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="numeric mt-1 text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-neutral-500">{detail}</p>
    </div>
  );
}
