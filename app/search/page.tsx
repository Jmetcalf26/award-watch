import { CABIN_CLASSES } from "seats-mcp/core";

import { parseSearchParams, runSearch } from "@/lib/search";
import { ResultsTable } from "./ResultsTable";
import { SearchForm } from "./SearchForm";

export const metadata = { title: "Search · Award Watch" };

/**
 * The URL is the search. Reading it in a Server Component keeps results
 * shareable and back-button correct, which a server action could not be.
 */
export default async function SearchPage(props: PageProps<"/search">) {
  const params = await props.searchParams;
  const { query, errors, empty } = parseSearchParams(params);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Search</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Award availability across mileage programs. Each page of results costs
          one API call against a daily quota of roughly 1,000.
        </p>
      </div>

      <SearchForm initial={query} cabins={CABIN_CLASSES} />

      {errors.length > 0 ? (
        <ul className="space-y-1 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      ) : null}

      {empty ? (
        <p className="rounded-lg border border-dashed border-neutral-300 p-8 text-center text-sm text-neutral-500 dark:border-neutral-700">
          Enter a route and date to search.
        </p>
      ) : null}

      {query ? <Results query={query} /> : null}
    </div>
  );
}

async function Results({
  query,
}: {
  query: NonNullable<ReturnType<typeof parseSearchParams>["query"]>;
}) {
  let outcome;
  try {
    outcome = await runSearch(query);
  } catch (error) {
    return (
      <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
        <p className="font-medium">Search failed</p>
        <p className="mt-1">
          {error instanceof Error ? error.message : "Unknown error"}
        </p>
      </div>
    );
  }

  const cheapest = outcome.matches[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm text-neutral-500">
        <span>
          <strong className="text-neutral-900 dark:text-neutral-100">
            {outcome.matches.length}
          </strong>{" "}
          of {outcome.considered} itineraries match
        </span>
        <span>
          {outcome.scanned} availability records ·{" "}
          {outcome.cached ? (
            <span title="Served from the 15-minute local cache">
              cached, 0 API calls
            </span>
          ) : (
            `${outcome.apiCalls} API call${outcome.apiCalls === 1 ? "" : "s"}`
          )}
        </span>
        {cheapest ? (
          <span>
            cheapest{" "}
            <strong className="text-neutral-900 dark:text-neutral-100">
              {cheapest.miles.toLocaleString("en-US")}
            </strong>{" "}
            via {cheapest.source}
          </span>
        ) : null}
      </div>

      {outcome.warnings.map((warning) => (
        <p
          key={warning}
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          {warning}
        </p>
      ))}

      <ResultsTable trips={outcome.matches} />

      <p className="text-xs text-neutral-500">
        Times are local to each airport; <span className="text-amber-600">+1</span>{" "}
        marks a next-day arrival. A seat count of{" "}
        <span className="text-neutral-400">?</span> means the program does not
        publish one — American, for example — so those rows are never hidden by
        the minimum-seats filter. Ranking covers only the pages fetched, and
        upstream orders by mileage; raise Pages for wider coverage.
      </p>
    </div>
  );
}
