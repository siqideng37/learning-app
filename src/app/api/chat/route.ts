import { NextResponse } from "next/server";
import { getPipelineDeps } from "@/pipeline/deps";
import { prepareAsk, finishAsk } from "@/pipeline/ask";
import { runCapture } from "@/pipeline/capture";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    threadId?: string; mode?: "ask" | "capture"; text?: string;
  };
  const text = body.text?.trim();
  if (!text) return NextResponse.json({ error: "text is required" }, { status: 400 });

  const deps = getPipelineDeps();

  if (body.mode === "capture") {
    const summary = await runCapture(deps, { text, mode: "capture" });
    return NextResponse.json(summary);
  }

  // Ask: prepare, then stream the answer; run finishAsk after the stream ends.
  const prep = await prepareAsk(deps, { threadId: body.threadId, text });
  const encoder = new TextEncoder();
  let answer = "";
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of deps.llm.answer(text, prep.context, prep.history)) {
          answer += chunk;
          controller.enqueue(encoder.encode(chunk));
        }
      } catch (err) {
        controller.error(err);
        return;
      }
      controller.close();
      // Persist + ingest after the client has the full answer. Guard separately:
      // the controller is already closed, so failures here must be logged, not
      // routed through controller.error (which would be a silent no-op).
      try {
        await finishAsk(deps, {
          threadId: prep.threadId, question: text, answer, isFirstTurn: prep.isFirstTurn,
        });
      } catch (err) {
        console.error("finishAsk failed for thread", prep.threadId, err);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "x-thread-id": prep.threadId,
      "cache-control": "no-store",
    },
  });
}
