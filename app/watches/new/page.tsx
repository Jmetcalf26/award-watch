import { CABIN_CLASSES } from "seats-mcp/core";

import { PageHeader } from "@/app/ui/primitives";
import { WatchForm } from "./WatchForm";

export const metadata = { title: "New watch" };

export default function NewWatchPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="New watch"
        lede="Checked on a schedule. You are emailed only when something actually changes — new space, a real price drop, or your target being hit."
      />
      <WatchForm cabins={CABIN_CLASSES} />
    </div>
  );
}
