"use client";

import { useState, useTransition } from "react";

import {
  deleteWatchAction,
  runWatchNowAction,
  toggleWatchAction,
} from "@/app/actions/watches";
import { Button } from "@/app/ui/primitives";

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
      {message ? (
        <span className="text-xs text-muted">{message}</span>
      ) : null}

      <Button
        variant="primary"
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
      </Button>

      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await toggleWatchAction(id, !enabled);
          })
        }
      >
        {enabled ? "Pause" : "Resume"}
      </Button>

      {confirming ? (
        <>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => startTransition(async () => void deleteWatchAction(id))}
          >
            Really delete
          </Button>
          <Button variant="ghost" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <Button
          variant="ghost"
          className="text-bad hover:text-bad"
          onClick={() => setConfirming(true)}
        >
          Delete
        </Button>
      )}
    </div>
  );
}
