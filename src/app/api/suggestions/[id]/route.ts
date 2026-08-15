import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { updateSuggestionStatus } from "@/db/repo/suggestions-repo";

const VALID_STATUSES = ["explored", "dismissed"] as const;

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { status?: string };
  if (!VALID_STATUSES.includes(body.status as (typeof VALID_STATUSES)[number])) {
    return NextResponse.json({ error: "status must be 'explored' or 'dismissed'" }, { status: 400 });
  }
  await updateSuggestionStatus(getDb(), id, body.status as "explored" | "dismissed");
  return new NextResponse(null, { status: 204 });
}
