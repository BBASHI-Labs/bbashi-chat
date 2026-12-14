import { NextResponse } from "next/server";
import { isHttps } from "@/lib/access";
import { enter, GUEST_COOKIE } from "@/lib/guests";
import { rightTry, tooMany, wrongTry } from "@/lib/limit";

// A guest's way in: POST { token, code } from /g/<token>. Right: this device gets the pass (cookie) and the code is spent.
export async function POST(req: Request) {
  const wait = tooMany("guest", req);
  if (wait) return new Response(wait, { status: 429 });
  const b = await req.json().catch(() => ({}));
  const r = enter(String(b.token ?? ""), String(b.code ?? ""));
  if ("error" in r) { wrongTry("guest", req); return new Response(r.error, { status: 403 }); }
  rightTry("guest", req);
  const res = NextResponse.json({ ok: true });
  const age = r.pass.expires ? Math.max(60, Math.floor((r.pass.expires - Date.now()) / 1000)) : 60 * 60 * 24 * 365;
  res.cookies.set(GUEST_COOKIE, r.cookie, { httpOnly: true, sameSite: "lax", secure: isHttps(req), maxAge: age, path: "/" });
  return res;
}
