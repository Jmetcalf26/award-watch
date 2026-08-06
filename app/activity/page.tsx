import Link from "next/link";

import { env } from "@/lib/env";
import { usageByDay } from "@/lib/queries";
import {
  chatSpendToday,
  quotaToday,
  recentApiCalls,
  recentChatTurns,
} from "@/lib/usage";
import {
  Badge,
  EmptyState,
  PageHeader,
  SectionTitle,
  Stat,
  TableFrame,
} from "@/app/ui/primitives";

export const dynamic = "force-dynamic";
export const metadata = { title: "Activity" };

function ago(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

const SOURCE_TONE: Record<string, "info" | "good" | "neutral"> = {
  poll: "info",
  search: "good",
  chat: "neutral",
  manual: "neutral",
};

export default function ActivityPage() {
  const quota = quotaToday();
  const chat = chatSpendToday();
  const calls = recentApiCalls(40);
  const turns = recentChatTurns(15);
  const daily = usageByDay(7);
  const budget = env().POLL_DAILY_BUDGET;

  const hitRate =
    quota.requests > 0
      ? Math.round((quota.cacheHits / quota.requests) * 100)
      : null;
  const peak = Math.max(1, ...daily.map((day) => day.calls ?? 0));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity"
        lede={
          <>
            Everything that reached an upstream API, tagged by what caused it.
            Live logs:{" "}
            <code className="rounded border border-line bg-inset px-1 py-0.5 text-xs">
              journalctl --user -u award-watch-poll -f
            </code>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Seats.aero calls today"
          value={String(quota.total)}
          detail={
            quota.bySource.length > 0 ? (
              <span className="flex flex-wrap gap-1.5">
                {quota.bySource.map((source) => (
                  <Badge key={source.source} tone={SOURCE_TONE[source.source]}>
                    {source.source} {source.calls}
                  </Badge>
                ))}
              </span>
            ) : (
              "none yet"
            )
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
          tone="accent"
          detail={`${chat.turns} turn${chat.turns === 1 ? "" : "s"}`}
        />
      </div>

      <p className="text-xs leading-relaxed text-subtle">
        The scheduled budget is {budget} calls/day, but that ceiling gates only
        polling. Interactive searches and chat draw on the same ~1,000/day
        partner quota and are counted here rather than capped — deliberately, so
        a long chat session cannot starve a{" "}
        <Link href="/" className="underline underline-offset-2">
          watch
        </Link>{" "}
        of its scheduled runs.
      </p>

      {daily.length > 0 ? (
        <section>
          <SectionTitle aside="scheduled polling only">
            Last 7 days
          </SectionTitle>
          <ul className="flex items-end gap-2">
            {daily.map((day) => {
              const dayCalls = day.calls ?? 0;
              return (
                <li key={day.day} className="flex-1 text-center">
                  <div className="flex h-16 items-end">
                    <div
                      className="w-full rounded-t bg-accent"
                      style={{
                        height: `${Math.max(2, (dayCalls / peak) * 100)}%`,
                      }}
                      title={`${dayCalls} calls`}
                    />
                  </div>
                  <p className="numeric mt-1 text-xs font-medium">{dayCalls}</p>
                  <p className="numeric text-[0.6875rem] text-subtle">
                    {day.day.slice(5)}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section>
        <SectionTitle>Chat turns</SectionTitle>
        {turns.length === 0 ? (
          <EmptyState title="No chat turns recorded">
            <Link href="/chat" className="underline underline-offset-2">
              Ask something
            </Link>{" "}
            and the tokens, cost and tool calls land here.
          </EmptyState>
        ) : (
          <ul className="space-y-2">
            {turns.map((turn) => {
              const tools = JSON.parse(turn.tools) as string[];
              return (
                <li
                  key={turn.id}
                  className="rounded-xl border border-line bg-card p-3.5 shadow-card"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <p className="text-sm font-medium">{turn.question}</p>
                    <p className="numeric text-xs text-subtle">
                      {ago(turn.started_at)}
                    </p>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge tone={turn.status === "ok" ? "good" : "bad"}>
                      {turn.status}
                    </Badge>
                    {turn.unsourced_count > 0 ? (
                      <Badge
                        tone="bad"
                        title="Flight detail in the reply that appeared in no tool result. Heuristic: it catches invented tokens, not a real flight number attached to the wrong city."
                      >
                        {turn.unsourced_count} unsourced
                      </Badge>
                    ) : null}
                    <Badge tone="info">${turn.cost_usd.toFixed(4)}</Badge>
                    <Badge>
                      {turn.input_tokens.toLocaleString("en-US")} in
                      {turn.cache_read_tokens > 0
                        ? ` (${turn.cache_read_tokens.toLocaleString("en-US")} cached)`
                        : ""}
                    </Badge>
                    <Badge>
                      {turn.output_tokens.toLocaleString("en-US")} out
                    </Badge>
                    <Badge>
                      {turn.iterations} step{turn.iterations === 1 ? "" : "s"}
                    </Badge>
                    <Badge>
                      {turn.api_calls} seats.aero call
                      {turn.api_calls === 1 ? "" : "s"}
                    </Badge>
                    <Badge>
                      {turn.duration_ms === null
                        ? "—"
                        : `${(turn.duration_ms / 1000).toFixed(1)}s`}
                    </Badge>
                  </div>

                  {tools.length > 0 ? (
                    <p className="mt-2 text-xs text-muted">
                      tools: {tools.join(" · ")}
                    </p>
                  ) : null}
                  {turn.error ? (
                    <p className="mt-1 text-xs text-bad">{turn.error}</p>
                  ) : null}
                  {turn.unsourced_tokens ? (
                    <p className="mt-1 text-xs text-bad">
                      Unsourced: {turn.unsourced_tokens}
                    </p>
                  ) : null}
                  {turn.reply ? (
                    <details className="group mt-2">
                      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-xs text-subtle transition-colors hover:text-ink">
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
                        Reply
                      </summary>
                      <pre className="mt-2 overflow-x-auto rounded-lg border border-line bg-inset p-3 text-xs whitespace-pre-wrap">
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
        <SectionTitle aside={`${calls.length} most recent`}>
          Upstream calls
        </SectionTitle>
        {calls.length === 0 ? (
          <EmptyState title="Nothing recorded yet">
            Every call the app makes passes through one chokepoint, so this
            table is the whole picture once anything runs.
          </EmptyState>
        ) : (
          <TableFrame>
            <table className="data-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Source</th>
                  <th>Route</th>
                  <th>Kind</th>
                  <th className="align-right">Calls</th>
                  <th className="align-right">Scanned</th>
                  <th className="align-right">Time</th>
                </tr>
              </thead>
              <tbody>
                {calls.map((call, index) => (
                  <tr key={`${call.occurred_at}-${index}`}>
                    <td className="numeric whitespace-nowrap text-muted">
                      {ago(call.occurred_at)}
                    </td>
                    <td>
                      <Badge tone={SOURCE_TONE[call.source]}>
                        {call.source}
                      </Badge>
                    </td>
                    <td className="iata whitespace-nowrap">
                      {call.route ?? "—"}
                    </td>
                    <td className="text-muted">{call.kind}</td>
                    <td className="numeric align-right">
                      {call.cache_hit ? (
                        <span className="text-good">cached</span>
                      ) : (
                        call.calls
                      )}
                    </td>
                    <td className="numeric align-right text-muted">
                      {call.scanned ?? "—"}
                    </td>
                    <td className="numeric align-right text-muted">
                      {call.duration_ms === null ? "—" : `${call.duration_ms}ms`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFrame>
        )}
      </section>
    </div>
  );
}
