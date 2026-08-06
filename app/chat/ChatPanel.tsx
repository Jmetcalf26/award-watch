"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { createWatchFromProposal } from "@/app/actions/watches";
import { Markdown } from "@/app/ui/Markdown";
import { Badge, Button, Note, Route } from "@/app/ui/primitives";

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
  | { type: "done"; apiCalls: number; dailyRemaining: number; dailyLimit: number }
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
  {
    title: "Find the cheapest way home",
    prompt:
      "Cheapest way to get from LAX to DCA in late November for 2 people",
  },
  {
    title: "Compare mileage programs",
    prompt: "Compare programs for LAX to DCA on 2026-11-22 in economy",
  },
  {
    title: "Is this redemption worth it?",
    prompt: "Is 37,500 miles worth it if the cash fare is $218 each?",
  },
];

// ------------------------------------------------------------------ pieces

function ToolTrail({ tools, live }: { tools: string[]; live: boolean }) {
  if (tools.length === 0) return null;
  return (
    <ul className="mb-2 flex flex-wrap items-center gap-1.5">
      {tools.map((tool, index) => {
        const running = live && index === tools.length - 1;
        return (
          <li
            key={`${tool}-${index}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-sunken px-2 py-1 text-xs text-muted"
          >
            {running ? (
              <span className="size-1.5 animate-pulse rounded-full bg-accent" />
            ) : (
              <svg
                viewBox="0 0 24 24"
                className="size-3 text-good"
                fill="none"
                stroke="currentColor"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m5 13 4 4L19 7" />
              </svg>
            )}
            {TOOL_LABELS[tool] ?? tool}
          </li>
        );
      })}
    </ul>
  );
}

function ProposalCard({ proposal }: { proposal: WatchProposal }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<"idle" | "created" | "failed">("idle");
  const [message, setMessage] = useState<string | null>(null);

  if (state === "created") {
    return (
      <div className="mt-3">
        <Note tone="info">
          <span className="text-good">Watch created.</span> {message}
        </Note>
      </div>
    );
  }

  const window_ =
    proposal.departAfter || proposal.departBefore
      ? `depart ${proposal.departAfter ?? "00:00"}–${proposal.departBefore ?? "23:59"}`
      : null;

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-accent-soft bg-card shadow-card">
      <div className="flex items-center gap-2 border-b border-line bg-accent-soft px-3.5 py-2">
        <svg
          viewBox="0 0 24 24"
          className="size-4 text-accent-ink"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 8v4l2.5 2.5M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Z" />
        </svg>
        <p className="text-sm font-medium text-accent-ink">
          Create this watch?
        </p>
      </div>

      <div className="px-3.5 py-3">
        <p className="text-sm font-medium">{proposal.name}</p>

        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Route from={proposal.origin} to={proposal.destination} size="sm" />
          <span className="numeric text-xs text-muted">
            {proposal.startDate}
            {proposal.endDate !== proposal.startDate
              ? ` – ${proposal.endDate}`
              : ""}
          </span>
          <Badge>{proposal.cabin}</Badge>
          <Badge>
            {proposal.passengers} pax
          </Badge>
          {window_ ? <Badge>{window_}</Badge> : null}
          {proposal.maxStops === 0 ? <Badge tone="good">nonstop</Badge> : null}
          {proposal.alertThresholdMiles ? (
            <Badge tone="info">
              alert below{" "}
              {proposal.alertThresholdMiles.toLocaleString("en-US")} mi
            </Badge>
          ) : null}
        </div>

        <p className="mt-2 text-xs leading-relaxed text-muted">
          {proposal.rationale}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            size="sm"
            disabled={pending}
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
          </Button>
          {state === "failed" ? (
            <span className="text-xs text-bad">{message}</span>
          ) : (
            <span className="text-xs text-subtle">
              Nothing is saved until you click.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------- panel

export function ChatPanel({
  configured,
  dailyRemaining,
  dailyLimit,
}: {
  configured: boolean;
  dailyRemaining: number;
  dailyLimit: number;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  // Seeded from the server so the meter is right before the first question.
  const [remaining, setRemaining] = useState(dailyRemaining);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy]);

  // Grow the composer with its content instead of scrolling a one-line box.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    box.style.height = "0px";
    box.style.height = `${Math.min(box.scrollHeight, 180)}px`;
  }, [input]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;

    const history: Turn[] = [...turns, { role: "user", content: question }];
    setTurns([...history, { role: "assistant", content: "", tools: [] }]);
    setInput("");
    setBusy(true);

    const controller = new AbortController();
    abortRef.current = controller;

    // Mutate the last turn in place as events arrive.
    const patch = (fn: (turn: Turn) => Turn) =>
      setTurns((current) =>
        current.map((turn, i) => (i === current.length - 1 ? fn(turn) : turn))
      );

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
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
              setRemaining(event.dailyRemaining);
              break;
            case "error":
              patch((turn) => ({ ...turn, error: event.message }));
              break;
          }
        }
      }
    } catch (error) {
      // An abort is the user's own doing, not a failure to report.
      if (!controller.signal.aborted) {
        patch((turn) => ({
          ...turn,
          error: error instanceof Error ? error.message : "Request failed.",
        }));
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-16rem)] flex-col">
      {!configured ? (
        <div className="mb-4">
          <Note tone="warn" title="Chat is not configured">
            Set <code>ANTHROPIC_API_KEY</code> in{" "}
            <code>~/.config/award-watch/env</code> — get a key at
            console.anthropic.com.
          </Note>
        </div>
      ) : null}

      <div className="flex-1">
        {turns.length === 0 ? (
          <div>
            <p className="text-sm text-muted">
              Ask in plain language. Claude searches live award availability,
              compares programs, and can draft a watch for you to confirm.
            </p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-3">
              {SUGGESTIONS.map((suggestion) => (
                <li key={suggestion.title}>
                  <button
                    type="button"
                    disabled={!configured}
                    onClick={() => send(suggestion.prompt)}
                    className="h-full w-full rounded-xl border border-line bg-card p-3.5 text-left shadow-card transition-colors hover:border-line-strong hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <p className="text-sm font-medium">{suggestion.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      {suggestion.prompt}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ul className="space-y-5">
            {turns.map((turn, index) => {
              const last = index === turns.length - 1;
              return (
                <li key={index}>
                  {turn.role === "user" ? (
                    <div className="flex justify-end">
                      <p className="w-fit max-w-xl rounded-2xl rounded-br-md bg-ink px-3.5 py-2 text-sm whitespace-pre-wrap text-page">
                        {turn.content}
                      </p>
                    </div>
                  ) : (
                    <div className="max-w-3xl">
                      <ToolTrail
                        tools={turn.tools ?? []}
                        live={busy && last && !turn.content}
                      />

                      {turn.content ? (
                        <>
                          <Markdown>{turn.content}</Markdown>
                          {busy && last ? (
                            <span className="caret -mt-4 block" aria-hidden="true" />
                          ) : null}
                        </>
                      ) : busy && last && !turn.error ? (
                        <p className="text-sm text-muted">
                          <span className="caret">Thinking</span>
                        </p>
                      ) : null}

                      {turn.proposals?.map((proposal, i) => (
                        <ProposalCard key={i} proposal={proposal} />
                      ))}

                      {turn.error ? (
                        <div className="mt-3">
                          <Note tone="bad">{turn.error}</Note>
                        </div>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div ref={endRef} />
      </div>

      <div className="sticky bottom-4 mt-6">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send(input);
          }}
          className="rounded-2xl border border-line bg-card p-2 shadow-pop"
        >
          <div className="flex items-end gap-2">
            <textarea
              ref={boxRef}
              rows={1}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                // Enter sends; Shift+Enter is a newline. Anything longer than a
                // sentence is rare here, so sending is the common case.
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send(input);
                }
              }}
              disabled={!configured}
              placeholder="Ask about a route, a date range, or whether a redemption is worth it…"
              className="max-h-45 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm leading-relaxed placeholder:text-subtle focus:outline-none disabled:opacity-50"
            />
            {busy ? (
              <Button
                variant="secondary"
                onClick={() => abortRef.current?.abort()}
                title="Stop generating"
              >
                <span className="size-2.5 rounded-[2px] bg-bad" />
                Stop
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                disabled={!configured || !input.trim()}
              >
                Send
              </Button>
            )}
          </div>
        </form>

        <div className="mt-2 flex items-center justify-between gap-4 px-1 text-xs text-subtle">
          <p>
            <kbd className="rounded border border-line bg-sunken px-1">Enter</kbd>{" "}
            to send ·{" "}
            <kbd className="rounded border border-line bg-sunken px-1">
              Shift
            </kbd>
            +
            <kbd className="rounded border border-line bg-sunken px-1">
              Enter
            </kbd>{" "}
            for a new line
          </p>
          <p
            className="flex items-center gap-2"
            title={`Shared across chat and /search, resets at midnight UTC`}
          >
            <span className="numeric">
              {remaining}/{dailyLimit}
            </span>
            <span className="hidden sm:inline">searches left today</span>
            <span
              className="flex h-1.5 w-16 overflow-hidden rounded-full bg-inset"
              aria-hidden="true"
            >
              <span
                className="h-full rounded-full bg-accent transition-[width]"
                style={{
                  width: `${dailyLimit === 0 ? 0 : (remaining / dailyLimit) * 100}%`,
                }}
              />
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
