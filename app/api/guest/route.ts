import { NextResponse } from "next/server";
import { isHttps } from "@/lib/access";
import { enter, GUEST_COOKIE } from "@/lib/guests";
import { WAIT, forget, from, smallJson, try1 } from "@/lib/limit";

// A guest's way in: POST { token, code } from /g/<token>. Right: this device gets the pass (cookie) and the code is spent.
export async function POST(req: Request) {
  const b = await smallJson(req);
  if (!try1("guest:" + from(req))) return new Response(WAIT, { status: 429 });
  const r = enter(String(b.token ?? ""), String(b.code ?? ""));
  if ("error" in r) return new Response(r.error, { status: 403 });
  forget("guest:" + from(req));
  const res = NextResponse.json({ ok: true });
  const age = r.pass.expires ? Math.max(60, Math.floor((r.pass.expires - Date.now()) / 1000)) : 60 * 60 * 24 * 365;
  res.cookies.set(GUEST_COOKIE, r.cookie, { httpOnly: true, sameSite: "lax", secure: isHttps(req), maxAge: age, path: "/" });
  return res;
}
