import { isChatConfigured } from "@/lib/agent/chat";
import { PageHeader } from "@/app/ui/primitives";
import { ChatPanel } from "./ChatPanel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ask" };

export default function ChatPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Ask"
        lede="Describe what you want in plain language. Claude searches award availability, compares programs, values redemptions against cash, and can draft a watch for you to confirm."
      />
      <ChatPanel configured={isChatConfigured()} />
    </div>
  );
}
