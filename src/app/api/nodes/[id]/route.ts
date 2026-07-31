import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { getNodeWithEdges } from "@/db/repo/graph-repo";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getNodeWithEdges(getDb(), id);
  if (!detail) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({
    node: {
      id: detail.node.id, name: detail.node.name, type: detail.node.type,
      plane: detail.node.plane, summary: detail.node.summary,
    },
    edges: detail.edges.map((e) => ({
      relation: e.relation, kind: e.kind, description: e.description,
      sourceName: e.sourceName, targetName: e.targetName,
    })),
  });
}
