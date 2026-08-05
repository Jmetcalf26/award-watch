import { mailConfigProblem } from "@/lib/env";

export const metadata = { title: "Alerts · Award Watch" };

export default function AlertsPage() {
  const problem = mailConfigProblem();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Alerts</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Email sent when a watch finds new space or a genuine price drop.
        </p>
      </div>

      {problem ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {problem}
        </p>
      ) : (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          Email is configured.
        </p>
      )}

      <div className="rounded-lg border border-dashed border-neutral-300 p-8 text-center text-sm text-neutral-500 dark:border-neutral-700">
        Alerting is not built yet.
      </div>
    </div>
  );
}
