import { isChatConfigured } from "@/lib/agent/chat";
import { ChatPanel } from "./ChatPanel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ask · Award Watch" };

export default function ChatPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Ask</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Describe what you want in plain language. Claude searches award
          availability, compares programs, values redemptions against cash, and
          can draft a watch for you to confirm.
        </p>
      </div>

      <ChatPanel configured={isChatConfigured()} />
    </div>
  );
}
