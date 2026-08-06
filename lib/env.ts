/**
 * Environment parsing, shared by the web app and the poller.
 *
 * Nothing in lib/ may import from Next — these modules have to be loadable by
 * a bare `node poller/run.ts`.
 *
 * Secrets live in ~/.config/award-watch/env (mode 600) and reach the process
 * via `node --env-file`, not via a shell profile.
 */

import { z } from "zod";

const schema = z.object({
  SEATS_API_KEY: z
    .string()
    .min(1, "SEATS_API_KEY is missing. Is --env-file pointing at ~/.config/award-watch/env?"),
  AWARD_WATCH_DB: z.string().min(1).default("./data/award-watch.db"),
  /** Scheduled API calls allowed per day. 0 pauses all scheduled polling. */
  POLL_DAILY_BUDGET: z.coerce.number().int().nonnegative().default(400),
  // Interactive (chat + ad-hoc search) calls per day. Separate from the poll
  // budget on purpose: a busy afternoon of asking must not starve the
  // scheduled runs, and a quiet one must not licence unbounded searching.
  INTERACTIVE_DAILY_BUDGET: z.coerce.number().int().nonnegative().default(150),

  // Optional: enables the chat assistant. isChatConfigured() gates its use.
  ANTHROPIC_API_KEY: z.string().optional(),

  // Mail is validated loosely on purpose: the app must still boot before SMTP
  // is configured. isMailConfigured() gates actual sending.
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  ALERT_FROM: z.string().optional(),
  ALERT_TO: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) {
    return cached;
  }

  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment:\n${detail}`);
  }

  cached = parsed.data;
  return cached;
}

/** True when enough SMTP settings are present to attempt a send. */
export function isMailConfigured(): boolean {
  const e = env();
  return Boolean(e.SMTP_HOST && e.SMTP_PORT && e.SMTP_USER && e.SMTP_PASS && e.ALERT_TO);
}

/** Explains what is missing, for the alerts page and the poller log. */
export function mailConfigProblem(): string | undefined {
  const e = env();
  const missing = (
    [
      ["SMTP_HOST", e.SMTP_HOST],
      ["SMTP_PORT", e.SMTP_PORT],
      ["SMTP_USER", e.SMTP_USER],
      ["SMTP_PASS", e.SMTP_PASS],
      ["ALERT_TO", e.ALERT_TO],
    ] as const
  )
    .filter(([, value]) => !value)
    .map(([name]) => name);

  return missing.length === 0
    ? undefined
    : `Email is not configured. Set ${missing.join(", ")} in ~/.config/award-watch/env.`;
}
