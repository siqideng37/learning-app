import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { listThreads } from "@/db/repo/graph-repo";

export async function GET() {
  const threads = await listThreads(getDb());
  return NextResponse.json(threads);
}
