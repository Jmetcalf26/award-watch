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
POLL_DAILY_BUDGET=400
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

## API quota

Roughly 1,000 calls/day. Each page of a search is one call. Defaults of a
6-hour poll interval and one page cost 4 calls per watch per day, so 20 watches
uses about 8%. `POLL_DAILY_BUDGET` caps scheduled use and leaves headroom for
interactive searching, which the ledger cannot see.
