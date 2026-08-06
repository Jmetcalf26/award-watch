# Award Watch

A personal dashboard, search UI, and monitor for award flight availability,
built on the [seats.aero](https://seats.aero) partner API.

Single user, localhost only. Do not expose port 3000 off the machine — the
partner API terms do not contemplate redistribution, and there is no auth here.

## Why it exists

The seats.aero API returns only current state, with no price history. Polling
saved watches on a schedule both alerts on genuine changes and accumulates the
history the API cannot provide.

## Setup

Requires Node 20+ (developed on 25) and a sibling checkout of the MCP server at
`../seats.aero-mcp-server`, which supplies the award logic via a `file:`
dependency.

Secrets live in one file outside the repo, mode 600:

```
~/.config/award-watch/env
```

```sh
SEATS_API_KEY=pro_…
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=you@example.com
SMTP_PASS=…                 # Gmail needs 2FA and an App Password
ALERT_FROM="Award Watch <you@example.com>"
ALERT_TO=you@example.com
AWARD_WATCH_DB=/home/dev/flights/award-watch/data/award-watch.db
POLL_DAILY_BUDGET=400            # scheduled polling only
INTERACTIVE_DAILY_BUDGET=150     # chat + ad-hoc search
ANTHROPIC_API_KEY=sk-ant-…       # optional; enables /chat
LOG_LEVEL=info                   # optional; debug|info|warn|error
```

`.env.local` is a symlink to that file so Next picks it up natively:

```sh
ln -sfn "$HOME/.config/award-watch/env" .env.local
npm install
npm run migrate
npm run dev
```

### Why two mechanisms for one env file

Next reads `.env.local`. Plain node scripts (`poll`, `migrate`, `smoke`) use
`node --env-file`. Next **cannot** use `--env-file`: the Turbopack build
forwards exec argv into `NODE_OPTIONS`, which rejects that flag with
`ERR_WORKER_INVALID_EXEC_ARGV`. Both paths read the same file.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Rebuild the linked MCP package, then start Next on :3000 |
| `npm run build` / `start` | Production build and serve |
| `npm run migrate` | Apply schema migrations, print version and tables |
| `npm run smoke` | One real API call proving the core works outside MCP |
| `npm run poll` | Run the poller once (also driven by a systemd timer) |

## Conventions

**`lib/` must never import from Next.** No `next/cache`, no `server-only`, no
`@/app/*`. The poller loads these modules with a bare `node poller/run.ts`, so a
Next import there breaks it. `revalidatePath` belongs in `app/actions/*` only.

**Import `seats-mcp/core`, never `seats-mcp`.** The package root calls
`serveStdio()` at load time and would spawn an MCP server.

**Relative imports inside `lib/`, `scripts/` and `poller/` carry explicit `.ts`
extensions.** Node executes those files directly and its type stripping does not
rewrite specifiers.

**Times.** `observed_at` and friends are real UTC instants. Flight dates and
departure/arrival times are LOCAL airport strings stored verbatim — Seats.aero
sends them with a `Z` suffix that is a lie. Never pass them through `Date`.

**Taxes.** Seats.aero reports minor units (`560` is `$5.60`). `awardFromTrip()`
is the only supported conversion into the major units `valueAwards()` expects.

**Seat counts.** `0` upstream means the program does not publish counts
(American, for example), not that there are no seats. Rendered as `?` and exempt
from `minSeats` filtering.

## Chat assistant

`/chat` puts Claude Opus 5 in front of the same award logic the rest of the app
uses. Set `ANTHROPIC_API_KEY` in `~/.config/award-watch/env` to enable it; the
page works (and says so) without one.

It imports `seats-mcp/core` in-process rather than speaking MCP over stdio, so
chat searches share the 15-minute cache and the quota accounting with `/search`
and the poller.

### Never inventing flights

The assistant once produced a table of flight numbers, times and prices for a
question it had no data for. The cause was a tool defect, not a model defect:
`tripLine` rendered no route, so a search across twelve destinations returned
880 rows that could not be attributed to any city, and the gap got filled.
Four layers now stand against it, in descending order of how much work they do:

1. **Attribution.** Every rendered row carries its route (`DCA-MCO`, or
   `???-MCO` when upstream supplied no endpoint). This is the only layer that
   addresses a *real* flight number attached to the *wrong* city.
2. **Output shape.** `explore_destinations` works on availability records, which
   carry no flight numbers and no times. A discovery result contains nothing to
   copy, and says so.
3. **Prompt.** Every flight number, time, mileage figure and tax amount must
   appear in a tool result. Crucially it also says a discovery answer *may* be a
   ranked list of cities with no flight detail — the original fabrication
   happened because a bare city ranking felt like a non-answer.
4. **Detection.** `lib/agent/fabrication.ts` compares flight numbers and times
   in the reply against everything the tools returned, and records misses on
   `chat_turns` with a badge on `/activity`. Log-only: the reply has already
   streamed, and a false positive suppressing a correct answer is worse.
   It catches lexically novel invention only — a clean result is not evidence
   that an answer is correct.

### Budgets

Three limits are enforced in code, not in the prompt:

- **12 upstream API calls per question.** A circuit breaker for a runaway tool
  loop, sized so it never binds on an honest question — observed usage is 1–4
  calls. Every user message gets a fresh allowance.
- **`INTERACTIVE_DAILY_BUDGET` calls per day** (default 150), shared with
  `/search` and read live from `api_usage`, so it holds across reloads and
  separate conversations. This is the actual quota control; the per-question
  cap is not.
- **The assistant cannot create a watch.** `propose_watch` raises a card the
  user confirms; the server action then re-validates every field. Creating a
  watch commits recurring quota, so it takes a click.

The model is not told how much budget is left. Surfacing a remaining-calls
number invites it to run a narrower search to save one, and a worse answer
costs more than the call does — so the prompt tells it to search as much as the
question needs and lets the ceilings do the enforcing.

Anthropic API usage is a second meter alongside the Seats.aero quota — roughly
a few cents per exchange at Opus 5 pricing. The system prompt carries a cache
breakpoint, which covers the tool definitions too.

## Destination discovery

`explore_destinations` answers "where can I go cheaply?", which the search
endpoint cannot: it requires a destination. One call covers a whole
comma-separated candidate list, so a round trip over 20 cities is two calls —
one per direction, orientation swapped.

Candidates come from curated region sets in `seats-mcp/core`
(`destinationSets.ts`), shared so the MCP server and this app cannot disagree
about what `caribbean_mexico` means. They are bets pruned for award density, not
gazetteers, and a destination absent from every set is invisible — which is why
the model asks about region rather than guessing, and why every result states
which set it ranked over.

Two things the aggregation refuses to do:

- **Attribute a row to anything but its own `Route`.** Records with an
  unresolvable endpoint are counted and excluded, never assigned to a plausible
  neighbour.
- **Sum miles across programs silently.** 30k Alaska out plus 25k Aeroplan back
  is not a bookable 55k, so the mixed floor and the cheapest single-program
  total are separate columns. Live data shows this mattering: Nassau reads
  20,500 mixed and 28,000 as one award.

Origins are a list. "From DC" means `DCA,IAD,BWI` — DCA has a perimeter rule and
little partner long-haul, and the cheapest Miami round trip turns out to be from
BWI.

## Charts

The history chart uses **step interpolation**, not linear. An award price holds
until it changes, so a sloped segment would draw prices that never existed —
and since history is stored as a change log, step-after is the exact
reconstruction of the series.

One series means no legend; the heading names it. The line colour is
categorical slot 1 from the data-viz palette, validated against this app's
actual card surfaces (`#ffffff` light, `#171717` dark) — both modes pass the
lightness band, chroma floor and 3:1 contrast checks. The detail chart carries
a crosshair and readout; the dashboard glyph is `aria-hidden` and decorative,
because every value it shows is already stated as text beside it.

Snapshots older than 18 months are pruned on each poll.

## API quota

Roughly 1,000 calls/day. Each page of a search is one call. Defaults of a
6-hour poll interval and one page cost 4 calls per watch per day, so 20 watches
uses about 8%. `POLL_DAILY_BUDGET` caps scheduled polling only — interactive
search and chat spend from the same quota and are counted but not capped, so the
budget should leave them headroom. Interactive use has its own ceiling,
`INTERACTIVE_DAILY_BUDGET`, so the two cannot starve each other.
`/activity` shows the split.

## Observability

Every upstream call passes through `lib/apiCache.ts`, the one chokepoint, which
records a row in `api_usage` tagged with its source (`poll` | `search` | `chat`)
and whether the local cache served it. Chat turns record tokens, computed cost,
tools called, and iteration count in `chat_turns`. Both are pruned to 90 days by
the poller.

`/activity` renders all of it: calls today by source, cache hit rate, Claude
spend, and the recent call and turn logs. The dashboard quota meter reads the
same table, so it now counts every call rather than just the scheduled slice.

Logs are structured key=value lines from `lib/log.ts`. warn and error go to
stderr so `journalctl -p warning` filters usefully:

```
journalctl --user -u award-watch-poll -f
journalctl --user -u award-watch-web -p warning
```

`LOG_LEVEL` (`debug` | `info` | `warn` | `error`, default `info`) controls
verbosity; `debug` adds cache hits and individual tool calls.
