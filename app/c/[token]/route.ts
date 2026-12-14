import { NextResponse } from "next/server";
import { isHttps } from "@/lib/access";

// A private channel's invite link: remember it (7 days) and go to the front page; after the site password
// and signing in, the page joins the channel (POST /api/channels/join) and opens it.
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const res = new NextResponse(null, { status: 303, headers: { Location: "/" } });
  if (/^[\w-]{10,40}$/.test(token)) res.cookies.set("lvc_join", token, { sameSite: "lax", secure: isHttps(req), maxAge: 7 * 24 * 3600, path: "/" });
  return res;
}
