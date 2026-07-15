import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { createSessionToken, SESSION_COOKIE } from "@/auth/session";

export async function POST(req: Request) {
  const { password } = (await req.json()) as { password?: string };
  if (!password || password !== env().appPassword) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const token = await createSessionToken(env().authSecret);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
