"use client";

import { useState, useTransition } from "react";

import {
  drainOutboxAction,
  retryAlertAction,
  sendTestEmailAction,
} from "@/app/actions/alerts";

const BUTTON =
  "rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-50 " +
  "hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800";

export function AlertActions({ pendingCount }: { pendingCount: number }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  function run(action: () => Promise<{ success: boolean; message?: string; error?: string }>) {
    startTransition(async () => {
      setMessage(null);
      const result = await action();
      setFailed(!result.success);
      setMessage(result.error ?? result.message ?? null);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={BUTTON}
        disabled={pending}
        onClick={() => run(sendTestEmailAction)}
      >
        Send test email
      </button>
      {pendingCount > 0 ? (
        <button
          type="button"
          className={BUTTON}
          disabled={pending}
          onClick={() => run(drainOutboxAction)}
        >
          Send {pendingCount} pending
        </button>
      ) : null}
      {message ? (
        <span
          className={`text-sm ${failed ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-500"}`}
        >
          {message}
        </span>
      ) : null}
    </div>
  );
}

export function RetryButton({ id }: { id: number }) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      className="text-xs underline disabled:opacity-50"
      disabled={pending}
      onClick={() => startTransition(async () => void (await retryAlertAction(id)))}
    >
      {pending ? "retrying…" : "retry"}
    </button>
  );
}
