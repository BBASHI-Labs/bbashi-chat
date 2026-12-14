import { NextResponse } from "next/server";
import { NAME_COOKIE, cleanName, viewer } from "@/lib/access";
import { nameTaken, renameAccount } from "@/lib/accounts";
import { nameHasPass } from "@/lib/guests";
import { publish } from "@/lib/events";

export async function POST(req: Request) {
  const v = await viewer();
  if (!v.ok) return new Response("Open your invite link first.", { status: 401 });
  if (v.guest) return new Response("Your name comes with your invitation; ask whoever invited you to change it.", { status: 403 });
  const name = cleanName((await req.json().catch(() => ({}))).name);
  if (!name) return new Response("Type a name.", { status: 400 });
  if (nameTaken(name) && name.toLowerCase() !== v.account?.name.toLowerCase())
    return new Response(`"${name}" belongs to an account. Sign in, or pick another name.`, { status: 409 });
  if (nameHasPass(name)) return new Response(`"${name}" is taken. Pick another name.`, { status: 409 });
  if (v.account) {   // an account's name lives on the account (and carries its messages along)
    renameAccount(v.account.id, name);
    publish({ type: "channels" }); publish({ type: "avatars" }); publish({ type: "ranks" });
    return NextResponse.json({ name });
  }
  const res = NextResponse.json({ name });
  res.cookies.set(NAME_COOKIE, encodeURIComponent(name), { sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/" });
  return res;
}
