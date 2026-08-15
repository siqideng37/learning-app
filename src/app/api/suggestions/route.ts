import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { listPendingSuggestions } from "@/db/repo/suggestions-repo";

export async function GET() {
  const suggestions = await listPendingSuggestions(getDb());
  return NextResponse.json(suggestions);
}
