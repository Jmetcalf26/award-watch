import Link from "next/link";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Saved watches, current best prices, and accumulated price history.
        </p>
      </div>

      <div className="rounded-lg border border-dashed border-neutral-300 p-8 text-center dark:border-neutral-700">
        <p className="text-sm text-neutral-500">
          Watches are not built yet. Ad-hoc search is ready to use.
        </p>
        <Link
          href="/search"
          className="mt-3 inline-block rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
        >
          Go to search
        </Link>
      </div>
    </div>
  );
}
