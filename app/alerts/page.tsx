import Link from "next/link";

import { mailConfigProblem } from "@/lib/env";
import { recentAlerts } from "@/lib/mailer";
import { AlertActions, RetryButton } from "./AlertActions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Alerts · Award Watch" };

function when(iso: string): string {
  return iso.replace("T", " ").slice(0, 16) + "Z";
}

export default function AlertsPage() {
  const problem = mailConfigProblem();
  const alerts = recentAlerts();
  const pending = alerts.filter((alert) => !alert.sent_at && alert.attempts < 5);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Alerts</h1>
        <p className="mt-1 text-sm text-neutral-500">
          One digest per watch per check, and only when something changed. A
          price that dips, recovers and dips again to the same level mails once.
        </p>
      </div>

      {problem ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {problem} Gmail requires two-factor auth and an App Password; an
          ordinary account password will be refused.
        </p>
      ) : null}

      <AlertActions pendingCount={pending.length} />

      {alerts.length === 0 ? (
        <p className="rounded-lg border border-dashed border-neutral-300 p-8 text-center text-sm text-neutral-500 dark:border-neutral-700">
          Nothing yet. Alerts appear here as watches find changes.
        </p>
      ) : (
        <ul className="space-y-2">
          {alerts.map((alert) => (
            <li
              key={alert.id}
              className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium">{alert.subject}</p>
                <p className="numeric text-xs text-neutral-500">
                  {when(alert.created_at)}
                </p>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                {alert.sent_at ? (
                  <span className="text-emerald-700 dark:text-emerald-500">
                    sent {when(alert.sent_at)}
                  </span>
                ) : alert.attempts >= 5 ? (
                  <span className="text-red-600 dark:text-red-400">
                    gave up after {alert.attempts} attempts
                  </span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-500">
                    queued{alert.attempts > 0 ? ` · ${alert.attempts} attempts` : ""}
                  </span>
                )}
                {alert.watch_name ? (
                  <Link
                    href={`/watches/${alert.watch_id}`}
                    className="text-neutral-500 underline"
                  >
                    {alert.watch_name}
                  </Link>
                ) : null}
                {alert.sent_at ? null : <RetryButton id={alert.id} />}
              </div>

              {alert.send_error ? (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {alert.send_error}
                </p>
              ) : null}

              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-neutral-500">
                  message
                </summary>
                <pre className="numeric mt-1 overflow-x-auto rounded bg-neutral-100 p-2 text-xs whitespace-pre-wrap dark:bg-neutral-950">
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
