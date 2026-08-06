/**
 * Usage accounting for both meters: Seats.aero quota and Anthropic spend.
 *
 * Before this existed, `polls` recorded only scheduled runs, so every search
 * from the UI or from chat spent quota the dashboard never showed. Everything
 * that reaches upstream is recorded here instead, tagged with its source.
 */

import { db, nowIso } from "./db.ts";

export type UsageSource = "poll" | "search" | "chat" | "manual";

export interface ApiCallRecord {
  source: UsageSource;
  /** Which collector ran: trip-level or availability-level. */
  kind: "trips" | "availability";
  route?: string;
  /** Upstream calls actually issued — zero on a cache hit. */
  calls: number;
  cacheHit: boolean;
  scanned?: number;
  durationMs?: number;
  watchId?: number;
}

export function recordApiCall(record: ApiCallRecord): void {
  db()
    .prepare(
      `INSERT INTO api_usage (occurred_at, source, kind, route, calls, cache_hit, scanned, duration_ms, watch_id)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(
      nowIso(),
      record.source,
      record.kind,
      record.route ?? null,
      record.calls,
      record.cacheHit ? 1 : 0,
      record.scanned ?? null,
      record.durationMs ?? null,
      record.watchId ?? null
    );
}

// Claude Opus 5, USD per million tokens. Cache reads bill at ~0.1x input and
// 5-minute cache writes at 1.25x, which is why they are counted separately
// rather than folded into input_tokens.
const RATE_PER_MTOK = {
  input: 5.0,
  output: 25.0,
  cacheRead: 0.5,
  cacheWrite: 6.25,
} as const;

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export function costUsd(usage: TokenUsage): number {
  return (
    (usage.inputTokens * RATE_PER_MTOK.input +
      usage.outputTokens * RATE_PER_MTOK.output +
      usage.cacheReadTokens * RATE_PER_MTOK.cacheRead +
      usage.cacheWriteTokens * RATE_PER_MTOK.cacheWrite) /
    1_000_000
  );
}

export interface ChatTurnRecord extends TokenUsage {
  startedAt: string;
  durationMs: number;
  question: string;
  reply: string;
  tools: string[];
  iterations: number;
  apiCalls: number;
  status: "ok" | "error" | "refusal";
  error?: string;
  /** Human-readable summary of unsourced flight detail, when any was found. */
  unsourced?: string;
  unsourcedCount?: number;
}

export function recordChatTurn(record: ChatTurnRecord): number {
  const result = db()
    .prepare(
      `INSERT INTO chat_turns (
         started_at, duration_ms, question, reply, tools, iterations,
         input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
         cost_usd, api_calls, status, error, unsourced_tokens, unsourced_count
       ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      record.startedAt,
      record.durationMs,
      record.question.slice(0, 4000),
      record.reply.slice(0, 20000),
      JSON.stringify(record.tools),
      record.iterations,
      record.inputTokens,
      record.outputTokens,
      record.cacheReadTokens,
      record.cacheWriteTokens,
      costUsd(record),
      record.apiCalls,
      record.status,
      record.error ?? null,
      record.unsourced ?? null,
      record.unsourcedCount ?? 0
    );

  return Number(result.lastInsertRowid);
}

// ------------------------------------------------------------------ reads

function utcMidnight(now: Date = new Date()): string {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  ).toISOString();
}

export interface QuotaToday {
  total: number;
  bySource: { source: string; calls: number }[];
  cacheHits: number;
  requests: number;
}

/** Every upstream call today, not just the scheduled ones. */
export function quotaToday(now: Date = new Date()): QuotaToday {
  const since = utcMidnight(now);
  const database = db();

  const total = (
    database
      .prepare("SELECT COALESCE(SUM(calls), 0) AS n FROM api_usage WHERE occurred_at >= ?")
      .get(since) as { n: number }
  ).n;

  const bySource = database
    .prepare(
      `SELECT source, SUM(calls) AS calls FROM api_usage
       WHERE occurred_at >= ? GROUP BY source ORDER BY calls DESC`
    )
    .all(since) as unknown as { source: string; calls: number }[];

  const counts = database
    .prepare(
      `SELECT COUNT(*) AS requests, COALESCE(SUM(cache_hit), 0) AS hits
       FROM api_usage WHERE occurred_at >= ?`
    )
    .get(since) as { requests: number; hits: number };

  return { total, bySource, cacheHits: counts.hits, requests: counts.requests };
}

/** Calls today from user-initiated work: chat and ad-hoc search. */
export function interactiveCallsToday(now: Date = new Date()): number {
  return (
    db()
      .prepare(
        `SELECT COALESCE(SUM(calls), 0) AS n FROM api_usage
         WHERE occurred_at >= ? AND source IN ('chat', 'search')`
      )
      .get(utcMidnight(now)) as { n: number }
  ).n;
}

export interface ChatSpend {
  turns: number;
  costUsd: number;
  apiCalls: number;
}

export function chatSpendSince(sinceIso: string): ChatSpend {
  const row = db()
    .prepare(
      `SELECT COUNT(*) AS turns, COALESCE(SUM(cost_usd), 0) AS cost,
              COALESCE(SUM(api_calls), 0) AS calls
       FROM chat_turns WHERE started_at >= ?`
    )
    .get(sinceIso) as { turns: number; cost: number; calls: number };

  return { turns: row.turns, costUsd: row.cost, apiCalls: row.calls };
}

export function chatSpendToday(now: Date = new Date()): ChatSpend {
  return chatSpendSince(utcMidnight(now));
}

export interface RecentApiCall {
  occurred_at: string;
  source: string;
  kind: string;
  route: string | null;
  calls: number;
  cache_hit: number;
  scanned: number | null;
  duration_ms: number | null;
}

export function recentApiCalls(limit = 40): RecentApiCall[] {
  return db()
    .prepare(
      `SELECT occurred_at, source, kind, route, calls, cache_hit, scanned, duration_ms
       FROM api_usage ORDER BY occurred_at DESC LIMIT ?`
    )
    .all(limit) as unknown as RecentApiCall[];
}

export interface RecentChatTurn {
  id: number;
  started_at: string;
  duration_ms: number | null;
  question: string;
  reply: string | null;
  tools: string;
  iterations: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  cost_usd: number;
  api_calls: number;
  status: string;
  error: string | null;
  unsourced_tokens: string | null;
  unsourced_count: number;
}

export function recentChatTurns(limit = 20): RecentChatTurn[] {
  return db()
    .prepare(`SELECT * FROM chat_turns ORDER BY started_at DESC LIMIT ?`)
    .all(limit) as unknown as RecentChatTurn[];
}

/** Drops usage rows older than the retention window. */
export function pruneUsage(days = 90): number {
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const database = db();
  const a = database.prepare("DELETE FROM api_usage WHERE occurred_at < ?").run(cutoff);
  const b = database.prepare("DELETE FROM chat_turns WHERE started_at < ?").run(cutoff);
  return Number(a.changes) + Number(b.changes);
}
