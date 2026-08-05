"use client";

import { useState, useTransition } from "react";

import {
  deleteWatchAction,
  runWatchNowAction,
  toggleWatchAction,
} from "@/app/actions/watches";

const BUTTON =
  "rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-50 " +
  "hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800";

export function WatchControls({
  id,
  enabled,
}: {
  id: number;
  enabled: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={BUTTON}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setMessage(null);
            const result = await runWatchNowAction(id);
            setMessage(result.success ? "Checked." : (result.error ?? "Failed."));
          })
        }
      >
        {pending ? "Working…" : "Run now"}
      </button>

      <button
        type="button"
        className={BUTTON}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await toggleWatchAction(id, !enabled);
          })
        }
      >
        {enabled ? "Pause" : "Resume"}
      </button>

      {confirming ? (
        <>
          <button
            type="button"
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            disabled={pending}
            onClick={() => startTransition(async () => void deleteWatchAction(id))}
          >
            Really delete
          </button>
          <button type="button" className={BUTTON} onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </>
      ) : (
        <button
          type="button"
          className={`${BUTTON} text-red-600 dark:text-red-400`}
          onClick={() => setConfirming(true)}
        >
          Delete
        </button>
      )}

      {message ? (
        <span className="text-sm text-neutral-500">{message}</span>
      ) : null}
    </div>
  );
}
