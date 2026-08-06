/**
 * Schema migrations, gated on SQLite's `user_version`.
 *
 * Append only — never edit a shipped migration. The query surface is about a
 * dozen statements, so there is no ORM.
 *
 * Time discipline: `observed_at`, `started_at`, `created_at` and `sent_at` are
 * real UTC ISO instants. `date`, `depart_time` and `arrive_time` are LOCAL
 * airport strings copied verbatim from Seats.aero and must never be passed
 * through a JS Date or a SQLite datetime() function.
 */

export const MIGRATIONS: readonly string[] = [
  // 1 — watches, run log, price history, alert state, outbox, request cache.
  `
  CREATE TABLE watches (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    origin TEXT NOT NULL,
    destination TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    cabin TEXT NOT NULL,
    passengers INTEGER NOT NULL DEFAULT 1,
    max_stops INTEGER,
    depart_after TEXT,
    depart_before TEXT,
    arrive_after TEXT,
    arrive_before TEXT,
    sources TEXT,
    carriers TEXT,
    max_pages INTEGER NOT NULL DEFAULT 1,
    alert_on_new INTEGER NOT NULL DEFAULT 1,
    alert_drop_pct REAL NOT NULL DEFAULT 0.05,
    alert_threshold_miles INTEGER,
    alert_cooldown_minutes INTEGER NOT NULL DEFAULT 180,
    poll_interval_minutes INTEGER NOT NULL DEFAULT 360,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_polled_at TEXT,
    consecutive_errors INTEGER NOT NULL DEFAULT 0,
    last_error TEXT
  );

  CREATE TABLE polls (
    id INTEGER PRIMARY KEY,
    watch_id INTEGER NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    api_calls INTEGER NOT NULL DEFAULT 0,
    scanned INTEGER NOT NULL DEFAULT 0,
    matches INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    error TEXT
  );
  CREATE INDEX polls_started ON polls(started_at);
  CREATE INDEX polls_watch ON polls(watch_id, started_at);

  CREATE TABLE snapshots (
    id INTEGER PRIMARY KEY,
    watch_id INTEGER NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
    poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    observed_at TEXT NOT NULL,
    offer_key TEXT NOT NULL,
    date TEXT NOT NULL,
    source TEXT NOT NULL,
    cabin TEXT NOT NULL,
    flight_numbers TEXT NOT NULL DEFAULT '',
    miles INTEGER,
    taxes INTEGER,
    taxes_currency TEXT,
    seats INTEGER NOT NULL DEFAULT 0,
    stops INTEGER,
    duration_minutes INTEGER,
    depart_time TEXT,
    arrive_time TEXT,
    availability_id TEXT
  );
  CREATE INDEX snapshots_watch_time ON snapshots(watch_id, observed_at);
  CREATE INDEX snapshots_offer_time ON snapshots(watch_id, offer_key, observed_at);

  CREATE TABLE offer_state (
    watch_id INTEGER NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
    offer_key TEXT NOT NULL,
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    last_miles INTEGER NOT NULL,
    best_miles INTEGER NOT NULL,
    last_seats INTEGER NOT NULL DEFAULT 0,
    present INTEGER NOT NULL DEFAULT 1,
    notified_new_at TEXT,
    notified_miles INTEGER,
    notified_at TEXT,
    PRIMARY KEY (watch_id, offer_key)
  );

  CREATE TABLE watch_state (
    watch_id INTEGER PRIMARY KEY REFERENCES watches(id) ON DELETE CASCADE,
    best_miles INTEGER,
    best_offer_key TEXT,
    best_ever_miles INTEGER,
    threshold_latched INTEGER NOT NULL DEFAULT 0,
    last_alert_at TEXT
  );

  CREATE TABLE alerts (
    id INTEGER PRIMARY KEY,
    watch_id INTEGER NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
    poll_id INTEGER REFERENCES polls(id) ON DELETE SET NULL,
    kinds TEXT NOT NULL,
    subject TEXT NOT NULL,
    body_text TEXT NOT NULL,
    body_html TEXT,
    created_at TEXT NOT NULL,
    sent_at TEXT,
    send_error TEXT,
    attempts INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX alerts_unsent ON alerts(sent_at, attempts);
  CREATE INDEX alerts_watch ON alerts(watch_id, created_at);

  CREATE TABLE api_cache (
    key TEXT PRIMARY KEY,
    fetched_at TEXT NOT NULL,
    payload TEXT NOT NULL,
    api_calls INTEGER NOT NULL
  );
  `,

  // 2 — usage accounting. `polls` only ever recorded scheduled runs, so the
  // quota meter ignored every interactive search. These two tables make both
  // meters (Seats.aero quota and Anthropic spend) reflect reality.
  `
  CREATE TABLE api_usage (
    id INTEGER PRIMARY KEY,
    occurred_at TEXT NOT NULL,
    source TEXT NOT NULL,
    kind TEXT NOT NULL,
    route TEXT,
    calls INTEGER NOT NULL,
    cache_hit INTEGER NOT NULL,
    scanned INTEGER,
    duration_ms INTEGER,
    watch_id INTEGER
  );
  CREATE INDEX api_usage_time ON api_usage(occurred_at);
  CREATE INDEX api_usage_source ON api_usage(source, occurred_at);

  CREATE TABLE chat_turns (
    id INTEGER PRIMARY KEY,
    started_at TEXT NOT NULL,
    duration_ms INTEGER,
    question TEXT NOT NULL,
    reply TEXT,
    tools TEXT NOT NULL DEFAULT '[]',
    iterations INTEGER NOT NULL DEFAULT 0,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cache_read_tokens INTEGER NOT NULL DEFAULT 0,
    cache_write_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd REAL NOT NULL DEFAULT 0,
    api_calls INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    error TEXT
  );
  CREATE INDEX chat_turns_time ON chat_turns(started_at);
  `,

  // 3: flight detail in a reply that appeared in no tool result. Heuristic and
  // log-only — see lib/agent/fabrication.ts for what it cannot catch.
  `
  ALTER TABLE chat_turns ADD COLUMN unsourced_tokens TEXT;
  ALTER TABLE chat_turns ADD COLUMN unsourced_count INTEGER NOT NULL DEFAULT 0;
  `,
];
