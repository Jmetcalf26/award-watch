"use client";

import { useState, useTransition } from "react";

import {
  drainOutboxAction,
  retryAlertAction,
  sendTestEmailAction,
} from "@/app/actions/alerts";
import { Button } from "@/app/ui/primitives";

export function AlertActions({ pendingCount }: { pendingCount: number }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  function run(
    action: () => Promise<{ success: boolean; message?: string; error?: string }>
  ) {
    startTransition(async () => {
      setMessage(null);
      const result = await action();
      setFailed(!result.success);
      setMessage(result.error ?? result.message ?? null);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {message ? (
        <span className={`text-xs ${failed ? "text-bad" : "text-good"}`}>
          {message}
        </span>
      ) : null}
      {pendingCount > 0 ? (
        <Button
          variant="primary"
          disabled={pending}
          onClick={() => run(drainOutboxAction)}
        >
          Send {pendingCount} pending
        </Button>
      ) : null}
      <Button disabled={pending} onClick={() => run(sendTestEmailAction)}>
        Send test email
      </Button>
    </div>
  );
}

export function RetryButton({ id }: { id: number }) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      className="text-xs text-accent-ink underline underline-offset-2 disabled:opacity-50"
      disabled={pending}
      onClick={() => startTransition(async () => void (await retryAlertAction(id)))}
    >
      {pending ? "retrying…" : "retry"}
    </button>
  );
}
