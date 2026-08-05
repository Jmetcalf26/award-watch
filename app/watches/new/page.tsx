import { CABIN_CLASSES } from "seats-mcp/core";

import { WatchForm } from "./WatchForm";

export const metadata = { title: "New watch · Award Watch" };

export default function NewWatchPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">New watch</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Checked on a schedule. You are emailed only when something actually
          changes — new space, a real price drop, or your target being hit.
        </p>
      </div>
      <WatchForm cabins={CABIN_CLASSES} />
    </div>
  );
}
