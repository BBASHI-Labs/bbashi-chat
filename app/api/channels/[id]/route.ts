import { NextResponse } from "next/server";
import { rm } from "node:fs/promises";
import path from "node:path";
import { isSiteOwner, onlyManager, requireChannel } from "@/lib/access";
import { FILES_DIR, cleanLook, deleteChannel, listChannels, renameChannel, setChannelKind, setChannelLook } from "@/lib/db";
import { publish, refreshPresence } from "@/lib/events";
import { applyRules, closeRoom } from "@/lib/livekit";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  const ok = await requireChannel(id);
  if (ok instanceof Response) return ok;
  const no = onlyManager(ok.ch, ok.who, "change");
  if (no) return no;
  // { name?, icon?, color?, allow?, kind? } — what's left out stays as it was. (The site's own channels stay public.)
  const b = await req.json().catch(() => ({}));
  const name = b.name === undefined ? ok.ch.name : String(b.name).trim().slice(0, 40);
  if (!name) return new Response("Give the channel a name.", { status: 400 });
  const was = ok.ch;
  const look = cleanLook({ icon: "icon" in b ? b.icon : was.icon, color: "color" in b ? b.color : was.color, allow: { ...was.allow, ...(b.allow ?? {}) } });
  if (!look.allow.chat && !look.allow.voice) return new Response("Leave chat or voice on, or there's nothing to do there.", { status: 400 });
  renameChannel(id, name);
  setChannelLook(id, look);
  if ((b.kind === "public" || b.kind === "private") && b.kind !== was.kind && was.owner !== null) setChannelKind(id, b.kind);
  if (!look.allow.voice && was.allow.voice) await closeRoom(id);   // voice turned off: end the call
  else if (look.allow.camera !== was.allow.camera || look.allow.screen !== was.allow.screen) await applyRules(id, look.allow);
  if (b.kind === "private" && was.kind === "public") await refreshPresence();   // whoever isn't in it leaves its call
  publish({ type: "channels" });
  return NextResponse.json({ id, name, ...look });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  const ok = await requireChannel(id);
  if (ok instanceof Response) return ok;
  const no = isSiteOwner(ok.who.account) ? null : onlyManager(ok.ch, ok.who, "delete");
  if (no) return no;
  if (listChannels().length <= 1) return new Response("Keep at least one channel.", { status: 400 });
  const files = deleteChannel(id);
  await Promise.all(files.map((f) => rm(path.join(FILES_DIR, f), { force: true })));
  await closeRoom(id);
  publish({ type: "channels" });
  return new Response(null, { status: 204 });
}
