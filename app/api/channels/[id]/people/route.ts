import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { canAddPeople, canManage, isIn, requireChannel } from "@/lib/access";
import { accountById, accountByName } from "@/lib/accounts";
import { addMember, markMemberSeen, membersOf, removeMember, setChannelInvite, setChannelOwner, setMembersAdd } from "@/lib/db";
import { publish } from "@/lib/events";
import { removeFromRoom } from "@/lib/livekit";
import { passesOf } from "@/lib/guests";

// Who is in a private channel, and changing that.
// GET: { people: [{ name, owner, added, by }], invite: "/c/<token>" | null, inviteUntil, membersAdd, manage, add }
// POST one of: { add: name } { remove: name } { leave: true } { seen: true } { invite: "new" | "off" } { membersAdd: bool } { handOver: name }
type Ctx = { params: Promise<{ id: string }> };
const WEEK = 7 * 24 * 3600_000;

export async function GET(_req: Request, ctx: Ctx) {
  const ok = await requireChannel(Number((await ctx.params).id));
  if (ok instanceof Response) return ok;
  const { ch, who } = ok;
  const owner = ch.owner === null ? null : accountById(ch.owner);
  const people = [
    ...(owner ? [{ name: owner.name, owner: true, added: ch.created, by: null as string | null }] : []),
    ...membersOf(ch.id).map((m) => ({ name: accountById(m.account)?.name ?? "?", owner: false, added: m.added, by: m.by ? accountById(m.by)?.name ?? null : null })),
  ];
  const manage = canManage(ch, who);
  return NextResponse.json({ people, invite: manage && ch.invite ? `/c/${ch.invite}` : null, inviteUntil: manage ? ch.inviteUntil : null,
    membersAdd: ch.membersAdd, manage, add: canAddPeople(ch, who),
    // everyone in the room sees which guests can come in (the owner manages them through /guests)
    guests: passesOf(ch.id).filter((g) => !g.revoked && (!g.expires || g.expires > Date.now())).map((g) => ({ name: g.name, until: g.expires })) });
}

export async function POST(req: Request, ctx: Ctx) {
  const ok = await requireChannel(Number((await ctx.params).id));
  if (ok instanceof Response) return ok;
  const { ch, who } = ok, me = who.account;
  if (ch.kind !== "private") return new Response("Everyone can join a public channel.", { status: 400 });
  if (!me) return new Response("Sign in first.", { status: 401 });
  const b = await req.json().catch(() => ({}));
  const done = () => { publish({ type: "channels" }); return new Response(null, { status: 204 }); };

  if (b.seen) { markMemberSeen(ch.id, me.id); return new Response(null, { status: 204 }); }
  if (b.leave) {
    if (ch.owner === me.id) return new Response("You own it: hand it to someone first, or delete it.", { status: 400 });
    removeMember(ch.id, me.id); await removeFromRoom(ch.id, `a${me.id}`); return done();
  }
  if (b.add !== undefined) {
    if (!canAddPeople(ch, who)) return new Response("Only the owner can add people here.", { status: 403 });
    const p = accountByName(String(b.add));
    if (!p) return new Response("No account with that name.", { status: 404 });
    if (p.id !== ch.owner) addMember(ch.id, p.id, me.id);
    return done();
  }
  if (!canManage(ch, who)) return new Response("Only the owner can change who's in it.", { status: 403 });
  if (b.remove !== undefined) {
    const p = accountByName(String(b.remove));
    if (!p || p.id === ch.owner) return new Response("They can't be removed.", { status: 400 });
    removeMember(ch.id, p.id); await removeFromRoom(ch.id, `a${p.id}`); return done();
  }
  if (b.invite === "new") { setChannelInvite(ch.id, randomBytes(12).toString("base64url"), Date.now() + WEEK); return done(); }
  if (b.invite === "off") { setChannelInvite(ch.id, null, null); return done(); }
  if (typeof b.membersAdd === "boolean") { setMembersAdd(ch.id, b.membersAdd); return done(); }
  if (b.handOver !== undefined) {
    const p = accountByName(String(b.handOver));
    if (!p || !isIn(ch, { name: p.name, account: p, guest: null }) || ch.owner === null) return new Response("Hand it to someone who's in it.", { status: 400 });
    const old = ch.owner;
    setChannelOwner(ch.id, p.id); removeMember(ch.id, p.id); addMember(ch.id, old, p.id, true);
    return done();
  }
  return new Response("Nothing to do.", { status: 400 });
}
