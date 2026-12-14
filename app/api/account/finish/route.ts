import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { cleanName } from "@/lib/access";
import { createAccount, identityAccount, linkIdentity, nameTaken, type Via } from "@/lib/accounts";
import { PENDING_COOKIE, letIn, signIn, take } from "@/lib/auth";
import { getAvatar, setAvatar } from "@/lib/db";
import { publish } from "@/lib/events";

// Finishing an account started with Discord/Google/Microsoft/Apple: the name they picked.
type Pending = { provider: string; subject: string; name: string; picture: string | null };

export async function GET() {   // what the name screen pre-fills
  const p = take<Pending>((await cookies()).get(PENDING_COOKIE)?.value, true);
  return p ? NextResponse.json({ provider: p.provider, name: p.name }) : new Response(null, { status: 404 });
}

export async function POST(req: Request) {
  const key = (await cookies()).get(PENDING_COOKIE)?.value;
  const p = take<Pending>(key, true);
  if (!p) return new Response("That took too long. Start again.", { status: 400 });
  if (!(await letIn())) return new Response("Use the site password first.", { status: 401 });
  const name = cleanName((await req.json().catch(() => ({}))).name);
  if (!name) return new Response("Pick a name.", { status: 400 });
  if (nameTaken(name)) return new Response(`"${name}" already belongs to an account.`, { status: 409 });
  if (identityAccount(p.provider, p.subject)) return new Response("This sign-in already has an account: sign in instead.", { status: 409 });
  take(key);
  const a = createAccount(name, { via: p.provider as Via });
  linkIdentity(a.id, p.provider, p.subject);
  if (p.picture && !getAvatar(name)) {   // bring their picture along, if they have none here yet
    try {
      const r = await fetch(p.picture, { signal: AbortSignal.timeout(5000) });
      const type = r.headers.get("content-type") ?? "";
      const data = new Uint8Array(await r.arrayBuffer());
      if (r.ok && /^image\/(jpeg|png|webp)$/.test(type) && data.length < 300_000) { setAvatar(name, type, data); publish({ type: "avatars" }); }
    } catch { /* no picture then */ }
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PENDING_COOKIE, "", { maxAge: 0, path: "/" });
  return signIn(res, req, a);
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PENDING_COOKIE, "", { maxAge: 0, path: "/" });
  return res;
}
