import { NextResponse } from "next/server";
import { ACCESS_COOKIE, YEAR, accessToken, codeMatches, isHttps } from "@/lib/access";
import { getChannel } from "@/lib/db";

// The invite link: /join/<code>[?c=<channel>]. A right code lets you in for a year (you still
// pick a name); c opens that channel.
// The redirect is relative, so it stays on whatever address the link was opened with (behind proxies too).
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const ok = codeMatches(code);
  const ch = ok ? getChannel(Number(q.get("c")) || 0) : undefined;
  const res = new NextResponse(null, { status: 303, headers: { Location: !ok ? "/?bad=1" : ch ? `/?c=${ch.id}` : "/" } });
  if (!ok) return res;
  res.cookies.set(ACCESS_COOKIE, accessToken(code), { httpOnly: true, sameSite: "lax", secure: isHttps(req), maxAge: YEAR, path: "/" });
  return res;
}
