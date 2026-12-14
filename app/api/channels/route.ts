import { NextResponse } from "next/server";
import { MAX_OWN_CHANNELS, channelsFor, isSiteOwner, viewer } from "@/lib/access";
import { accountByName } from "@/lib/accounts";
import { addMember, channelsOwnedBy, cleanLook, createChannel, listChannels } from "@/lib/db";
import { publish } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await viewer();
  if (!v.ok || !v.name) return new Response("Sign in first.", { status: 401 });
  return NextResponse.json(await channelsFor());
}

// Making a channel needs an account (it stays yours on every device): { name, kind: public|private,
// people?: [names] (private), icon?, color?, allow? }. Up to 5 each; the site owner's are the site's own channels.
export async function POST(req: Request) {
  const v = await viewer();
  if (!v.ok || !v.name) return new Response("Sign in first.", { status: 401 });
  const a = v.account;
  if (!a) return new Response("Making channels needs an account, so they stay yours on all your devices. Sign in or join first.", { status: 403 });
  const b = await req.json().catch(() => ({}));
  const name = String(b.name ?? "").trim().slice(0, 40);
  if (!name) return new Response("Give the channel a name.", { status: 400 });
  const owner = isSiteOwner(a);
  if (!owner && channelsOwnedBy(a.id) >= MAX_OWN_CHANNELS) return new Response(`You have ${MAX_OWN_CHANNELS} channels already: delete one to make another.`, { status: 400 });
  if (listChannels().length >= 200) return new Response("That's plenty of channels.", { status: 400 });
  const look = cleanLook(b);
  if (!look.allow.chat && !look.allow.voice) return new Response("Leave chat or voice on, or there's nothing to do there.", { status: 400 });
  const kind = b.kind === "private" ? "private" : "public";
  // the site owner's public channels are the site's own (no owner); everything else belongs to its maker
  const ch = createChannel(name, v.name, look, kind, owner && kind === "public" ? null : a.id);
  if (kind === "private" && Array.isArray(b.people))
    for (const n of b.people.slice(0, 50)) { const p = accountByName(String(n)); if (p && p.id !== a.id) addMember(ch.id, p.id, a.id); }
  publish({ type: "channels" });
  return NextResponse.json({ id: ch.id });
}
