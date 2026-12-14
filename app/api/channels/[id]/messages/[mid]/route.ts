import { NextResponse } from "next/server";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { isSiteOwner, requireChannel } from "@/lib/access";
import { isReaction } from "@/lib/emoji";
import { FILES_DIR, deleteMessage, editMessage, getMessage, toggleReaction } from "@/lib/db";
import { publish } from "@/lib/events";

// One message: edit or delete your own (PATCH / DELETE), react to anyone's (POST { emoji }: on, or off again).
// The site owner may delete any message (for reports and the house rules).
type Ctx = { params: Promise<{ id: string; mid: string }> };

async function find(ctx: Ctx, takePart = true) {
  const p = await ctx.params;
  const ok = await requireChannel(Number(p.id), { takePart });
  if (ok instanceof Response) return ok;
  const m = getMessage(Number(p.mid));
  if (!m || m.channelId !== ok.ch.id) return new Response("No such message.", { status: 404 });
  return { ...ok, m };
}
const changed = (id: number) => { const m = getMessage(id)!; publish({ type: "message-update", message: m }); return NextResponse.json(m); };

export async function PATCH(req: Request, ctx: Ctx) {
  const ok = await find(ctx);
  if (ok instanceof Response) return ok;
  if (ok.m.author !== ok.me) return new Response("You can only edit your own messages.", { status: 403 });
  if (ok.m.deleted) return new Response("That message was deleted.", { status: 410 });
  const text = String((await req.json().catch(() => ({}))).text ?? "").trim().slice(0, 4000);
  if (!text) return new Response("A message can't be empty (delete it instead).", { status: 400 });
  if (text !== ok.m.text) editMessage(ok.m.id, text);
  return changed(ok.m.id);
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const ok = await find(ctx, false);
  if (ok instanceof Response) return ok;
  if (ok.m.author !== ok.me && !isSiteOwner(ok.who.account)) return new Response("You can only delete your own messages.", { status: 403 });
  const file = deleteMessage(ok.m.id);
  if (file) await unlink(path.join(FILES_DIR, path.basename(file))).catch(() => {});
  return changed(ok.m.id);
}

export async function POST(req: Request, ctx: Ctx) {
  const ok = await find(ctx);
  if (ok instanceof Response) return ok;
  if (ok.m.deleted) return new Response("That message was deleted.", { status: 410 });
  const emoji = String((await req.json().catch(() => ({}))).emoji ?? "");
  if (!isReaction(emoji)) return new Response("A reaction is one emoji.", { status: 400 });
  toggleReaction(ok.m.id, emoji, ok.me);
  return changed(ok.m.id);
}
