import { NextResponse } from "next/server";
import { canManage, cleanName, requireChannel } from "@/lib/access";
import { accountByName } from "@/lib/accounts";
import { createPass, getPass, nameHasPass, passesOf, renewCode, revokePass } from "@/lib/guests";
import { publish } from "@/lib/events";
import { removeFromRoom } from "@/lib/livekit";

// Guest passes of a private room (its owner, or the site owner for the site's own rooms).
// GET: { guests: [...] }
// POST one of: { create: { name, days: 1 | 7 | 30 | 0 (until removed) } } -> { id, link, code, expires }
//              { newCode: id } -> { code }   { remove: id }
type Ctx = { params: Promise<{ id: string }> };
const DAY = 86400_000;

async function owner(ctx: Ctx) {
  const ok = await requireChannel(Number((await ctx.params).id));
  if (ok instanceof Response) return ok;
  if (ok.ch.kind !== "private") return new Response("Guests are for private rooms.", { status: 400 });
  if (!canManage(ok.ch, ok.who) || !ok.who.account) return new Response("Only the room's owner can invite guests.", { status: 403 });
  return ok;
}

export async function GET(_req: Request, ctx: Ctx) {
  const ok = await owner(ctx);
  if (ok instanceof Response) return ok;
  return NextResponse.json({ guests: passesOf(ok.ch.id) });
}

export async function POST(req: Request, ctx: Ctx) {
  const ok = await owner(ctx);
  if (ok instanceof Response) return ok;
  const b = await req.json().catch(() => ({}));
  if (b.create) {
    const name = cleanName(b.create.name);
    if (name.length < 2) return new Response("Type their name.", { status: 400 });
    if (accountByName(name) || nameHasPass(name)) return new Response(`"${name}" is already someone here. Add something, like their company: "${name} (Acme)".`, { status: 409 });
    const days = [1, 7, 30, 0].includes(Number(b.create.days)) ? Number(b.create.days) : 7;
    // "Today" lasts to the end of the day (Swiss time is close enough to the server's day for this)
    const expires = days === 0 ? null : days === 1 ? new Date(new Date().setHours(23, 59, 59, 999)).getTime() : Date.now() + days * DAY;
    const p = createPass(ok.ch.id, name, ok.who.account!.id, expires);
    publish({ type: "channels" });
    return NextResponse.json({ id: p.id, link: `/g/${p.token}`, code: p.code, expires });
  }
  const p = getPass(Number(b.newCode ?? b.remove));
  if (!p || p.channel !== ok.ch.id) return new Response("No such guest.", { status: 404 });
  if (b.newCode !== undefined) {
    const code = renewCode(p.id);
    return code ? NextResponse.json({ code }) : new Response("That pass has ended: make a new one.", { status: 400 });
  }
  if (b.remove !== undefined) {
    revokePass(p.id);
    await removeFromRoom(p.channel, `g${p.id}`);   // out of the call at once
    publish({ type: "channels" });               // their open page hears it and is cut off
    return new Response(null, { status: 204 });
  }
  return new Response("Nothing to do.", { status: 400 });
}
