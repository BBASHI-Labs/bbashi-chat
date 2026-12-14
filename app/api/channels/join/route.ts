import { NextResponse } from "next/server";
import { viewer } from "@/lib/access";
import { addMember, channelByInvite } from "@/lib/db";
import { publish } from "@/lib/events";

// Joining a private channel through its invite link (/c/<token> left the token in the lvc_join cookie):
// POST { token } -> { id, name }. Needs an account.
export async function POST(req: Request) {
  const v = await viewer();
  if (!v.ok || !v.name) return new Response("Sign in first.", { status: 401 });
  const token = String((await req.json().catch(() => ({}))).token ?? "");
  const ch = token ? channelByInvite(token) : undefined;
  if (!ch) return new Response("That invite link has run out. Ask for a new one.", { status: 404 });
  if (!v.account) return NextResponse.json({ id: ch.id, name: ch.name, needAccount: true });
  if (ch.owner !== v.account.id) addMember(ch.id, v.account.id, ch.owner, true);
  publish({ type: "channels" });
  return NextResponse.json({ id: ch.id, name: ch.name });
}
