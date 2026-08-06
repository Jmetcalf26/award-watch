/**
 * Structured logging to stdout.
 *
 * systemd captures stdout into the journal for both units, so one line per
 * event with parseable key=value fields is the whole strategy — no log files
 * to rotate, and `journalctl --user -u award-watch-*` is the single view.
 *
 * Deliberately dependency-free and Next-free: the poller loads this with a
 * bare `node poller/run.ts`.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function threshold(): number {
  const configured = (process.env.LOG_LEVEL ?? "info").toLowerCase();
  return ORDER[configured as LogLevel] ?? ORDER.info;
}

export type LogFields = Record<string, string | number | boolean | null | undefined>;

/** `key=value`, quoting only when the value would otherwise break the pairing. */
function render(fields: LogFields): string {
  return Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => {
      const text = String(value);
      return /[\s"=]/.test(text) ? `${key}=${JSON.stringify(text)}` : `${key}=${text}`;
    })
    .join(" ");
}

function emit(level: LogLevel, component: string, message: string, fields?: LogFields): void {
  if (ORDER[level] < threshold()) {
    return;
  }

  const line = [
    new Date().toISOString(),
    level.toUpperCase().padEnd(5),
    `[${component}]`,
    message,
    fields ? render(fields) : "",
  ]
    .filter(Boolean)
    .join(" ");

  // stderr for warn/error so journalctl -p can filter on priority.
  if (level === "error" || level === "warn") {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  /** Logs an unknown thrown value at error level and returns its message. */
  exception(message: string, error: unknown, fields?: LogFields): string;
}

export function logger(component: string): Logger {
  return {
    debug: (message, fields) => emit("debug", component, message, fields),
    info: (message, fields) => emit("info", component, message, fields),
    warn: (message, fields) => emit("warn", component, message, fields),
    error: (message, fields) => emit("error", component, message, fields),
    exception: (message, error, fields) => {
      const detail = error instanceof Error ? error.message : String(error);
      emit("error", component, message, {
        ...fields,
        error: detail,
        stack: error instanceof Error ? error.stack?.split("\n")[1]?.trim() : undefined,
      });
      return detail;
    },
  };
}

/** Milliseconds since the call, for duration fields. */
export function stopwatch(): () => number {
  const started = Date.now();
  return () => Date.now() - started;
}
