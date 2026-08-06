/**
 * The chat loop: Claude Opus 5 driving the award-search tools.
 *
 * Uses the SDK's tool runner rather than a hand-written loop — it handles
 * call -> execute -> feed-back, and the per-turn iteration is still visible
 * here so the budget and iteration ceiling can be enforced.
 */

import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta";

import { env } from "../env.ts";
import { logger, stopwatch } from "../log.ts";
import { costUsd, recordChatTurn } from "../usage.ts";
import { describeFabrication, detectUnsourced } from "./fabrication.ts";
import { buildTools, CallBudget, type AgentContext, type WatchProposal } from "./tools.ts";

const log = logger("chat");

/**
 * Upstream Seats.aero calls one user question may spend. A circuit breaker for
 * a runaway tool loop, not a quota control — the daily ceiling in env does that
 * job. Observed honest usage is 1-4 calls, so this should never bind in
 * practice; if it starts binding, raise it rather than let the model ration.
 */
export const CALLS_PER_TURN = 12;

/** Assistant turns per user message. Bounds a runaway tool loop. */
const MAX_ITERATIONS = 8;

const MODEL = "claude-opus-5";

export type ChatRole = "user" | "assistant";

export interface ChatTurn {
  role: ChatRole;
  content: string;
}

export type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string }
  | { type: "proposal"; proposal: WatchProposal }
  | { type: "done"; apiCalls: number; dailyRemaining: number; dailyLimit: number }
  | { type: "error"; message: string };

export function isChatConfigured(): boolean {
  return Boolean(env().ANTHROPIC_API_KEY);
}

export function chatConfigProblem(): string | undefined {
  return isChatConfigured()
    ? undefined
    : "Chat is not configured. Set ANTHROPIC_API_KEY in ~/.config/award-watch/env (get one at console.anthropic.com).";
}

function systemPrompt(today: string): string {
  return `You are the assistant inside Award Watch, a personal tool for finding award flights through the Seats.aero partner API. You are talking to its single owner, who books award travel for themselves and knows the basics of miles and programs.

Today's date is ${today}. Resolve relative dates against it — "Thanksgiving" means the fourth Thursday of November, "next month" means the month after ${today.slice(0, 7)}. If a date is genuinely ambiguous, ask; otherwise pick the sensible reading and say which you chose.

# What you can do
Search award availability, compare prices across dates and mileage programs, value redemptions against cash fares, and propose saved watches that monitor a route on a schedule and email the user when something changes.

# Award-domain facts you must get right
- **Seat counts of "seats not published" mean the program does not report them** — American is the common case. It does not mean zero seats. Never tell the user a flight has no availability on that basis; say the count is unpublished and to verify with the airline.
- **Departure and arrival times are LOCAL to each airport.** Never convert them to another timezone, and never assume same-day arrival on a red-eye.
- **The same physical flight is often sold at different prices by different programs.** When a user is deciding how to book, compare_programs is usually more useful than another search.
- **Taxes are shown in the currency charged and are not converted.** Do not add amounts in different currencies together.
- **Miles are not free.** When the user mentions a cash price, run value_award — a redemption below roughly 1.2-1.5 cents per mile is usually worse than paying cash.

# Searching
Search as much as the question genuinely needs. Limits are enforced in code, so do not ration yourself or narrow a search to save a call — an incomplete answer costs the user far more than an API call does. If you are unsure whether a second search would improve the answer, run it.

The one thing worth avoiding is redundancy: results from earlier in this conversation are still in front of you, and re-running the same route and dates returns the same rows. Widen or change a search rather than repeat one.

If a search is refused because a limit was reached, say so plainly, answer from what you have, and do not apologise at length.

# Communicating
Lead with the answer. The first sentence should be the thing the user would ask for if they said "just tell me." Supporting detail comes after.

Keep responses focused and brief. Present flight options as a short list or compact table — a handful of the best, not everything you retrieved. Do not restate the full tool output; you have already seen it and the user has not asked for a dump.

Be concrete about tradeoffs. "The 11,500-mile connection lands two hours earlier than the nonstop and costs half as much" is useful; "there are several options with different tradeoffs" is not.

When you propose a watch, tell the user to confirm the card — the watch is not created until they click. Never claim a watch is active when you have only proposed it.

Deliver what was asked at the scope intended. Make routine judgment calls yourself; check in only when different readings would lead to materially different work.`;
}

export interface ChatOptions {
  history: ChatTurn[];
  budget?: CallBudget;
  signal?: AbortSignal;
}

/**
 * Runs one user turn, yielding events as they happen. The caller streams these
 * to the browser.
 */
export async function* runChat({
  history,
  budget = new CallBudget(CALLS_PER_TURN, env().INTERACTIVE_DAILY_BUDGET),
  signal,
}: ChatOptions): AsyncGenerator<ChatEvent> {
  const problem = chatConfigProblem();
  if (problem) {
    yield { type: "error", message: problem };
    return;
  }

  const client = new Anthropic({ apiKey: env().ANTHROPIC_API_KEY });

  const startedAt = new Date().toISOString();
  const elapsed = stopwatch();
  const question = history[history.length - 1]?.content ?? "";
  const toolsUsed: string[] = [];
  const usage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
  let reply = "";
  let status: "ok" | "error" | "refusal" = "ok";
  let failure: string | undefined;
  // Every tool result verbatim, so the detector can ask what the model was
  // actually shown rather than what it says it was shown.
  const haystack: string[] = [];

  const persist = (iterations: number) => {
    const durationMs = elapsed();
    const cost = costUsd(usage);

    const unsourced = detectUnsourced(reply, haystack.join("\n"), toolsUsed);
    if (unsourced.count > 0) {
      // Never blocks: the reply has already streamed, and a false positive
      // suppressing a correct answer would be worse than the disease.
      log.warn("unsourced flight detail in reply", {
        detail: describeFabrication(unsourced),
        tools: toolsUsed.join(",") || "none",
      });
    }

    try {
      recordChatTurn({
        startedAt,
        durationMs,
        question,
        reply,
        tools: toolsUsed,
        iterations,
        apiCalls: budget.used,
        status,
        error: failure,
        unsourced: unsourced.count > 0 ? describeFabrication(unsourced) : undefined,
        unsourcedCount: unsourced.count,
        ...usage,
      });
    } catch (error) {
      log.exception("could not record chat turn", error);
    }
    log.info("turn complete", {
      status,
      iterations,
      tools: toolsUsed.join(",") || "none",
      seatsCalls: budget.used,
      in: usage.inputTokens,
      out: usage.outputTokens,
      cacheRead: usage.cacheReadTokens,
      cost: `$${cost.toFixed(4)}`,
      ms: durationMs,
    });
  };

  const pendingTools: string[] = [];
  const context: AgentContext = {
    budget,
    proposals: [],
    onToolStart: (name) => {
      pendingTools.push(name);
      toolsUsed.push(name);
      log.debug("tool call", { name });
    },
    onToolResult: (name, text) => {
      haystack.push(text);
      log.debug("tool result", { name, chars: text.length });
    },
  };

  const runner = client.beta.messages.toolRunner({
    model: MODEL,
    max_tokens: 16000,
    // Opus 5 thinks by default; leave it on. `high` effort is the default and
    // is the right floor for this kind of multi-step tool work.
    output_config: { effort: "high" },
    // Opus 5 classifiers can decline a request; "default" routes the retry by
    // refusal category rather than pinning a model that will later be retired.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [
      {
        type: "text",
        text: systemPrompt(new Date().toISOString().slice(0, 10)),
        // Tools render before system, so this one breakpoint caches both.
        cache_control: { type: "ephemeral" },
      },
    ],
    tools: buildTools(context),
    messages: history.map((turn) => ({ role: turn.role, content: turn.content })),
    stream: true,
  });

  if (signal) {
    runner.setRequestOptions({ signal });
  }

  let iterations = 0;

  try {
    for await (const stream of runner) {
      iterations += 1;

      // Tools run while the runner produces this stream, so anything recorded
      // by now belongs *before* this turn's text. Draining only after the
      // stream would show the indicator after the answer it informed.
      while (pendingTools.length > 0) {
        yield { type: "tool", name: pendingTools.shift() as string };
      }

      for await (const event of stream) {
        if (
          event.type === "content_block_delta" &&
          event.delta.type === "text_delta" &&
          event.delta.text
        ) {
          reply += event.delta.text;
          yield { type: "text", delta: event.delta.text };
        }
      }

      // Tool starts are recorded during execution; drain them between turns.
      while (pendingTools.length > 0) {
        yield { type: "tool", name: pendingTools.shift() as string };
      }
      while (context.proposals.length > 0) {
        yield { type: "proposal", proposal: context.proposals.shift() as WatchProposal };
      }

      const message: BetaMessage = await stream.finalMessage();

      // Accumulate across turns: `usage` is per assistant message, and one
      // user question can span several tool-using turns.
      usage.inputTokens += message.usage.input_tokens ?? 0;
      usage.outputTokens += message.usage.output_tokens ?? 0;
      usage.cacheReadTokens += message.usage.cache_read_input_tokens ?? 0;
      usage.cacheWriteTokens += message.usage.cache_creation_input_tokens ?? 0;

      // A refusal arrives as a successful response, not an error. Check it
      // before treating content as an answer.
      if (message.stop_reason === "refusal") {
        status = "refusal";
        failure = message.stop_details?.explanation ?? "declined by safety classifiers";
        log.warn("refusal", { category: message.stop_details?.category ?? "unknown" });
        persist(iterations);
        yield {
          type: "error",
          message:
            "Claude declined this request" +
            (message.stop_details?.explanation ? `: ${failure}` : "."),
        };
        return;
      }

      if (iterations >= MAX_ITERATIONS) {
        status = "error";
        failure = `hit the ${MAX_ITERATIONS}-iteration ceiling`;
        log.warn("iteration ceiling hit", { iterations, tools: toolsUsed.join(",") });
        persist(iterations);
        yield {
          type: "error",
          message: `Stopped after ${MAX_ITERATIONS} steps to avoid a runaway loop. Ask a narrower question.`,
        };
        return;
      }
    }
  } catch (error) {
    if (signal?.aborted) {
      log.info("aborted by client", { iterations, ms: elapsed() });
      return;
    }
    status = "error";
    failure = log.exception("turn failed", error, { iterations });
    persist(iterations);
    yield { type: "error", message: failure };
    return;
  }

  // Anything raised on the final turn, after the runner stopped iterating.
  while (pendingTools.length > 0) {
    yield { type: "tool", name: pendingTools.shift() as string };
  }
  while (context.proposals.length > 0) {
    yield { type: "proposal", proposal: context.proposals.shift() as WatchProposal };
  }

  persist(iterations);
  yield {
    type: "done",
    apiCalls: budget.used,
    dailyRemaining: budget.remainingToday,
    dailyLimit: budget.daily,
  };
}
