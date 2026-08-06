"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { createWatchFromProposal } from "@/app/actions/watches";

interface WatchProposal {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  cabin: string;
  passengers: number;
  maxStops?: number;
  departAfter?: string;
  departBefore?: string;
  arriveBefore?: string;
  alertThresholdMiles?: number;
  rationale: string;
}

type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string }
  | { type: "proposal"; proposal: WatchProposal }
  | { type: "done"; apiCalls: number; budgetRemaining: number }
  | { type: "error"; message: string };

interface Turn {
  role: "user" | "assistant";
  content: string;
  tools?: string[];
  proposals?: WatchProposal[];
  error?: string;
}

const TOOL_LABELS: Record<string, string> = {
  search_itineraries: "Searching flights",
  price_calendar: "Checking prices by date",
  compare_programs: "Comparing programs",
  value_award: "Valuing the redemption",
  list_watches: "Reading your watches",
  propose_watch: "Drafting a watch",
};

const SUGGESTIONS = [
  "Cheapest way to get from LAX to DCA in late November for 2 people",
  "Compare programs for LAX to DCA on 2026-11-22 in economy",
  "Is 37,500 miles worth it if the cash fare is $218 each?",
];

function ProposalCard({ proposal }: { proposal: WatchProposal }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<"idle" | "created" | "failed">("idle");
  const [message, setMessage] = useState<string | null>(null);

  if (state === "created") {
    return (
      <p className="mt-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
        Watch created. {message}
      </p>
    );
  }

  return (
    <div className="mt-2 rounded-lg border border-neutral-300 bg-neutral-50 p-3 dark:border-neutral-700 dark:bg-neutral-950">
      <p className="text-sm font-medium">Create this watch?</p>
      <p className="numeric mt-1 text-xs text-neutral-500">
        {proposal.origin} → {proposal.destination} · {proposal.startDate}
        {proposal.endDate !== proposal.startDate ? `..${proposal.endDate}` : ""} ·{" "}
        {proposal.cabin} · {proposal.passengers} pax
        {proposal.departAfter || proposal.departBefore
          ? ` · depart ${proposal.departAfter ?? "00:00"}-${proposal.departBefore ?? "23:59"}`
          : ""}
        {proposal.alertThresholdMiles
          ? ` · alert below ${proposal.alertThresholdMiles.toLocaleString("en-US")} mi`
          : ""}
      </p>
      <p className="mt-1 text-xs text-neutral-500">{proposal.rationale}</p>

      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          disabled={pending}
          className="rounded-md bg-neutral-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
          onClick={() =>
            startTransition(async () => {
              const result = await createWatchFromProposal(proposal);
              if (result.success) {
                setState("created");
                setMessage(result.message ?? "");
              } else {
                setState("failed");
                setMessage(result.error ?? "Could not create the watch.");
              }
            })
          }
        >
          {pending ? "Creating…" : "Create watch"}
        </button>
        {state === "failed" ? (
          <span className="text-xs text-red-600 dark:text-red-400">{message}</span>
        ) : (
          <span className="text-xs text-neutral-500">
            Nothing is saved until you click.
          </span>
        )}
      </div>
    </div>
  );
}

export function ChatPanel({ configured }: { configured: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [budget, setBudget] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;

    const history: Turn[] = [...turns, { role: "user", content: question }];
    setTurns([...history, { role: "assistant", content: "", tools: [] }]);
    setInput("");
    setBusy(true);

    // Mutate the last turn in place as events arrive.
    const patch = (fn: (turn: Turn) => Turn) =>
      setTurns((current) =>
        current.map((turn, i) => (i === current.length - 1 ? fn(turn) : turn))
      );

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: history.map((t) => ({ role: t.role, content: t.content })),
        }),
      });

      if (!response.body) {
        throw new Error(`No response stream (HTTP ${response.status}).`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // Newline-delimited JSON: keep the trailing partial line buffered.
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          let event: ChatEvent;
          try {
            event = JSON.parse(line) as ChatEvent;
          } catch {
            continue;
          }

          switch (event.type) {
            case "text":
              patch((turn) => ({ ...turn, content: turn.content + event.delta }));
              break;
            case "tool":
              patch((turn) => ({ ...turn, tools: [...(turn.tools ?? []), event.name] }));
              break;
            case "proposal":
              patch((turn) => ({
                ...turn,
                proposals: [...(turn.proposals ?? []), event.proposal],
              }));
              break;
            case "done":
              setBudget(event.budgetRemaining);
              break;
            case "error":
              patch((turn) => ({ ...turn, error: event.message }));
              break;
          }
        }
      }
    } catch (error) {
      patch((turn) => ({
        ...turn,
        error: error instanceof Error ? error.message : "Request failed.",
      }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {!configured ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Chat is not configured. Set <code>ANTHROPIC_API_KEY</code> in{" "}
          <code>~/.config/award-watch/env</code> — get a key at
          console.anthropic.com.
        </p>
      ) : null}

      {turns.length === 0 ? (
        <div className="rounded-lg border border-dashed border-neutral-300 p-6 dark:border-neutral-700">
          <p className="text-sm text-neutral-500">
            Ask in plain language. Try:
          </p>
          <ul className="mt-2 space-y-1">
            {SUGGESTIONS.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  disabled={!configured}
                  onClick={() => send(s)}
                  className="text-left text-sm text-neutral-700 underline underline-offset-2 hover:text-neutral-900 disabled:opacity-50 dark:text-neutral-300 dark:hover:text-neutral-100"
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ul className="space-y-4">
        {turns.map((turn, index) => (
          <li key={index}>
            {turn.role === "user" ? (
              <p className="ml-auto w-fit max-w-2xl rounded-lg bg-neutral-900 px-3 py-2 text-sm text-white dark:bg-neutral-100 dark:text-neutral-900">
                {turn.content}
              </p>
            ) : (
              <div className="max-w-3xl">
                {turn.tools && turn.tools.length > 0 ? (
                  <p className="mb-1 text-xs text-neutral-500">
                    {turn.tools.map((t) => TOOL_LABELS[t] ?? t).join(" · ")}
                  </p>
                ) : null}

                {turn.content ? (
                  <div className="text-sm whitespace-pre-wrap">{turn.content}</div>
                ) : busy && index === turns.length - 1 && !turn.error ? (
                  <p className="text-sm text-neutral-500">Thinking…</p>
                ) : null}

                {turn.proposals?.map((proposal, i) => (
                  <ProposalCard key={i} proposal={proposal} />
                ))}

                {turn.error ? (
                  <p className="mt-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                    {turn.error}
                  </p>
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div ref={endRef} />

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
        className="sticky bottom-4 flex gap-2 rounded-lg border border-neutral-200 bg-white p-2 dark:border-neutral-800 dark:bg-neutral-900"
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          disabled={!configured || busy}
          placeholder="Ask about a route, a date range, or whether a redemption is worth it…"
          className="flex-1 bg-transparent px-2 py-1.5 text-sm focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!configured || busy || !input.trim()}
          className="rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
        >
          {busy ? "…" : "Send"}
        </button>
      </form>

      <p className="text-xs text-neutral-500">
        {budget === null
          ? "Each conversation may spend up to 10 Seats.aero API calls."
          : `${budget} of 10 Seats.aero API calls left in this conversation. Reload the page to reset.`}
      </p>
    </div>
  );
}
