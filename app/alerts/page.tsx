import Link from "next/link";

import { mailConfigProblem } from "@/lib/env";
import { recentAlerts } from "@/lib/mailer";
import {
  Badge,
  EmptyState,
  Note,
  PageHeader,
} from "@/app/ui/primitives";
import { AlertActions, RetryButton } from "./AlertActions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Alerts" };

function when(iso: string): string {
  return `${iso.replace("T", " ").slice(0, 16)}Z`;
}

export default function AlertsPage() {
  const problem = mailConfigProblem();
  const alerts = recentAlerts();
  const pending = alerts.filter((alert) => !alert.sent_at && alert.attempts < 5);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Alerts"
        lede="One digest per watch per check, and only when something changed. A price that dips, recovers and dips again to the same level mails once."
        actions={<AlertActions pendingCount={pending.length} />}
      />

      {problem ? (
        <Note tone="warn" title="Email is not configured">
          {problem} Gmail requires two-factor auth and an App Password; an
          ordinary account password will be refused.
        </Note>
      ) : null}

      {alerts.length === 0 ? (
        <EmptyState title="Nothing yet">
          Alerts appear here as watches find changes, whether or not the email
          reaches you.
        </EmptyState>
      ) : (
        <ul className="space-y-2">
          {alerts.map((alert) => (
            <li
              key={alert.id}
              className="rounded-xl border border-line bg-card p-3.5 shadow-card"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="text-sm font-medium">{alert.subject}</p>
                <p className="numeric text-xs text-subtle">
                  {when(alert.created_at)}
                </p>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                {alert.sent_at ? (
                  <Badge tone="good">sent {when(alert.sent_at)}</Badge>
                ) : alert.attempts >= 5 ? (
                  <Badge tone="bad">
                    gave up after {alert.attempts} attempts
                  </Badge>
                ) : (
                  <Badge tone="warn">
                    queued
                    {alert.attempts > 0 ? ` · ${alert.attempts} attempts` : ""}
                  </Badge>
                )}
                {alert.watch_name ? (
                  <Link
                    href={`/watches/${alert.watch_id}`}
                    className="text-muted underline underline-offset-2 hover:text-ink"
                  >
                    {alert.watch_name}
                  </Link>
                ) : null}
                {alert.sent_at ? null : <RetryButton id={alert.id} />}
              </div>

              {alert.send_error ? (
                <p className="mt-2 text-xs text-bad">{alert.send_error}</p>
              ) : null}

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
                  Message
                </summary>
                <pre className="numeric mt-2 overflow-x-auto rounded-lg border border-line bg-inset p-3 text-xs whitespace-pre-wrap">
                  {alert.body_text}
                </pre>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
