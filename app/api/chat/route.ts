import { runChat, type ChatTurn } from "@/lib/agent/chat";

export const dynamic = "force-dynamic";
// Tool-using turns can run well past a serverless-style default.
export const maxDuration = 300;

/**
 * A route handler rather than a server action: the reply streams token by
 * token, and server actions return a single value.
 *
 * Events are newline-delimited JSON so the client can parse incrementally
 * without an SSE framing layer.
 */
export async function POST(request: Request): Promise<Response> {
  let history: ChatTurn[];

  try {
    const body = (await request.json()) as { messages?: unknown };
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return Response.json({ error: "messages array required" }, { status: 400 });
    }
    history = body.messages
      .filter(
        (turn): turn is ChatTurn =>
          typeof turn === "object" &&
          turn !== null &&
          (("role" in turn && (turn as ChatTurn).role === "user") ||
            (turn as ChatTurn).role === "assistant") &&
          typeof (turn as ChatTurn).content === "string" &&
          (turn as ChatTurn).content.trim() !== ""
      )
      // Keep the request bounded; the far past adds little for this use.
      .slice(-20);
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }

  if (history.length === 0) {
    return Response.json({ error: "no usable messages" }, { status: 400 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of runChat({ history, signal: request.signal })) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
      } catch (error) {
        controller.enqueue(
          encoder.encode(
            `${JSON.stringify({
              type: "error",
              message: error instanceof Error ? error.message : "Chat failed.",
            })}\n`
          )
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
