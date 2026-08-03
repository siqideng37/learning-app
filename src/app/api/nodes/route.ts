import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { listNodes } from "@/db/repo/graph-repo";

export async function GET(req: Request) {
  const search = new URL(req.url).searchParams.get("search") ?? undefined;
  const nodes = await listNodes(getDb(), search);
  return NextResponse.json(
    nodes.map((n) => ({ id: n.id, name: n.name, type: n.type, plane: n.plane })),
  );
}
