import { CABIN_CLASSES } from "seats-mcp/core";

import { parseSearchParams, runSearch } from "@/lib/search";
import { Badge, EmptyState, Note, PageHeader } from "@/app/ui/primitives";
import { ResultsTable } from "./ResultsTable";
import { SearchForm } from "./SearchForm";

export const metadata = { title: "Search" };

/**
 * The URL is the search. Reading it in a Server Component keeps results
 * shareable and back-button correct, which a server action could not be.
 */
export default async function SearchPage(props: PageProps<"/search">) {
  const params = await props.searchParams;
  const { query, errors, empty } = parseSearchParams(params);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Search"
        lede="Award availability across mileage programs. Each page of results costs one call against a daily quota of roughly 1,000, so the form only searches when you submit it."
      />

      <SearchForm initial={query} cabins={CABIN_CLASSES} />

      {errors.length > 0 ? (
        <Note tone="bad" title="Check the form">
          <ul className="mt-1 space-y-0.5">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </Note>
      ) : null}

      {empty ? (
        <EmptyState title="Enter a route and date">
          Results are driven entirely by the URL, so any search you run is
          shareable and survives the back button.
        </EmptyState>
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
      <Note tone="bad" title="Search failed">
        {error instanceof Error ? error.message : "Unknown error"}
      </Note>
    );
  }

  const cheapest = outcome.matches[0];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <p>
          <span className="numeric font-semibold">
            {outcome.matches.length}
          </span>{" "}
          <span className="text-muted">
            of {outcome.considered} itineraries match
          </span>
        </p>
        {cheapest ? (
          <p className="text-muted">
            cheapest{" "}
            <span className="numeric font-semibold text-ink">
              {cheapest.miles.toLocaleString("en-US")}
            </span>{" "}
            via {cheapest.source}
          </p>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          <Badge>{outcome.scanned} records scanned</Badge>
          {outcome.cached ? (
            <Badge tone="good" title="Served from the 15-minute local cache">
              cached · 0 API calls
            </Badge>
          ) : (
            <Badge tone="info">
              {outcome.apiCalls} API call{outcome.apiCalls === 1 ? "" : "s"}
            </Badge>
          )}
        </div>
      </div>

      {outcome.warnings.map((warning) => (
        <Note key={warning} tone="warn">
          {warning}
        </Note>
      ))}

      <ResultsTable trips={outcome.matches} />

      <p className="text-xs leading-relaxed text-subtle">
        Times are local to each airport; <span className="text-warn">+1</span>{" "}
        marks a next-day arrival. A seat count of <span>?</span> means the
        program does not publish one — American, for example — so those rows are
        never hidden by the minimum-seats filter. Ranking covers only the pages
        fetched, and upstream orders by mileage; raise Pages for wider coverage.
      </p>
    </div>
  );
}
