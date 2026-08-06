import { isChatConfigured } from "@/lib/agent/chat";
import { env } from "@/lib/env";
import { interactiveCallsToday } from "@/lib/usage";
import { PageHeader } from "@/app/ui/primitives";
import { ChatPanel } from "./ChatPanel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ask" };

export default function ChatPage() {
  const dailyLimit = env().INTERACTIVE_DAILY_BUDGET;
  const dailyRemaining = Math.max(0, dailyLimit - interactiveCallsToday());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ask"
        lede="Describe what you want in plain language. Claude searches award availability, compares programs, values redemptions against cash, and can draft a watch for you to confirm."
      />
      <ChatPanel
        configured={isChatConfigured()}
        dailyRemaining={dailyRemaining}
        dailyLimit={dailyLimit}
      />
    </div>
  );
}
