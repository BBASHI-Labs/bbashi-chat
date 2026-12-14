import { NextResponse } from "next/server";
import { requireChannel } from "@/lib/access";
import { addMessage, listMessages, getMessage } from "@/lib/db";
import { publish } from "@/lib/events";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  const ok = await requireChannel(id);
  if (ok instanceof Response) return ok;
  const before = Number(new URL(req.url).searchParams.get("before")) || undefined;
  return NextResponse.json(listMessages(id, before));
}

export async function POST(req: Request, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  const ok = await requireChannel(id, { takePart: true });
  if (ok instanceof Response) return ok;
  const me = ok.me;
  if (!ok.ch.allow.chat) return new Response("Chat is off in this channel.", { status: 403 });
  const body = await req.json().catch(() => ({}));
  const text = String(body.text ?? "").trim().slice(0, 4000);
  if (!text) return new Response("Empty message.", { status: 400 });
  // a reply: only to a message in this same channel
  const to = Number(body.replyTo) || null;
  const replyTo = to && getMessage(to)?.channelId === id ? to : null;
  const m = addMessage(id, me, text, null, replyTo);
  publish({ type: "message", message: m });
  return NextResponse.json(m);
}
