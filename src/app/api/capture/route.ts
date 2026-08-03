import { NextResponse } from "next/server";
import { runCapture } from "@/pipeline/capture";
import { getPipelineDeps } from "@/pipeline/deps";

export async function POST(req: Request) {
  const body = (await req.json()) as { text?: string; mode?: "capture" | "note" };
  const text = body.text?.trim();
  if (!text) {
    return NextResponse.json({ error: "text is required" }, { status: 400 });
  }
  const mode = body.mode === "note" ? "note" : "capture";
  const summary = await runCapture(getPipelineDeps(), { text, mode });
  return NextResponse.json(summary);
}
