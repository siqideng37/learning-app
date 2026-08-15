import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { listThreads, getThreadMessages, deleteThread } from "@/db/repo/graph-repo";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const thread = (await listThreads(db)).find((t) => t.id === id);
  if (!thread) return NextResponse.json({ error: "not found" }, { status: 404 });
  const messages = await getThreadMessages(db, id);
  return NextResponse.json({
    id: thread.id,
    title: thread.title,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
  });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await deleteThread(getDb(), id);
  return new NextResponse(null, { status: 204 });
}
