/**
 * SMTP delivery and the crash-safe outbox drain.
 *
 * Alerts are written to the database before any send is attempted, so a crash
 * between queueing and delivery delays a message rather than losing it. Each
 * run drains what is pending with a backoff, which also means an SMTP outage
 * is survivable without special handling.
 */

import nodemailer, { type Transporter } from "nodemailer";

import { db, nowIso } from "./db.ts";
import { env, isMailConfigured, mailConfigProblem } from "./env.ts";

const MAX_ATTEMPTS = 5;

let transporter: Transporter | undefined;

function transport(): Transporter {
  if (!transporter) {
    const e = env();
    transporter = nodemailer.createTransport({
      host: e.SMTP_HOST,
      port: e.SMTP_PORT,
      // 465 is implicit TLS; anything else negotiates STARTTLS.
      secure: e.SMTP_PORT === 465,
      auth: { user: e.SMTP_USER as string, pass: e.SMTP_PASS as string },
    });
  }
  return transporter;
}

export async function sendMail(
  subject: string,
  text: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const problem = mailConfigProblem();
  if (problem) {
    return { ok: false, error: problem };
  }

  const e = env();
  try {
    await transport().sendMail({
      from: e.ALERT_FROM ?? e.SMTP_USER,
      to: e.ALERT_TO,
      subject,
      text,
    });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unknown SMTP error",
    };
  }
}

export interface DrainResult {
  attempted: number;
  sent: number;
  failed: number;
  skipped: boolean;
  reason?: string;
}

/**
 * Sends everything pending. Exponential backoff is expressed as a minimum age
 * per attempt count, so a persistent SMTP failure does not spin.
 */
export async function drainOutbox(limit = 20): Promise<DrainResult> {
  if (!isMailConfigured()) {
    return {
      attempted: 0,
      sent: 0,
      failed: 0,
      skipped: true,
      reason: mailConfigProblem(),
    };
  }

  const pending = db()
    .prepare(
      `SELECT id, subject, body_text, attempts, created_at
       FROM alerts
       WHERE sent_at IS NULL AND attempts < ?
       ORDER BY created_at
       LIMIT ?`
    )
    .all(MAX_ATTEMPTS, limit) as unknown as {
    id: number;
    subject: string;
    body_text: string;
    attempts: number;
    created_at: string;
  }[];

  let sent = 0;
  let failed = 0;
  let attempted = 0;

  for (const alert of pending) {
    // 0, 1, 2, 4, 8 minutes before successive retries.
    const backoffMs =
      alert.attempts === 0 ? 0 : 2 ** (alert.attempts - 1) * 60_000;
    if (Date.now() - Date.parse(alert.created_at) < backoffMs) {
      continue;
    }

    attempted += 1;
    const result = await sendMail(alert.subject, alert.body_text);

    if (result.ok) {
      sent += 1;
      db()
        .prepare(
          "UPDATE alerts SET sent_at = ?, send_error = NULL, attempts = attempts + 1 WHERE id = ?"
        )
        .run(nowIso(), alert.id);
    } else {
      failed += 1;
      db()
        .prepare(
          "UPDATE alerts SET send_error = ?, attempts = attempts + 1 WHERE id = ?"
        )
        .run(result.error, alert.id);
    }
  }

  return { attempted, sent, failed, skipped: false };
}

export function resetAlertForRetry(id: number): void {
  db()
    .prepare("UPDATE alerts SET attempts = 0, send_error = NULL WHERE id = ?")
    .run(id);
}

export interface AlertRow {
  id: number;
  watch_id: number;
  watch_name: string | null;
  kinds: string;
  subject: string;
  body_text: string;
  created_at: string;
  sent_at: string | null;
  send_error: string | null;
  attempts: number;
}

export function recentAlerts(limit = 50): AlertRow[] {
  return db()
    .prepare(
      `SELECT a.*, w.name AS watch_name
       FROM alerts a LEFT JOIN watches w ON w.id = a.watch_id
       ORDER BY a.created_at DESC LIMIT ?`
    )
    .all(limit) as unknown as AlertRow[];
}
