import { NextResponse } from "next/server";
import { viewer } from "@/lib/access";
import { hold, siteOrigin } from "@/lib/auth";
import { authorizeUrl, isProvider, providers } from "@/lib/oauth";

// Off to Discord/Google/Microsoft/Apple. ?mode=link (from Settings) adds it to the signed-in account.
// The round trip's state is kept here (Apple comes back with a cross-site POST, which carries no cookies).
export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const p = (await ctx.params).provider;
  if (!isProvider(p) || !providers().includes(p)) return new Response("That sign-in isn't set up.", { status: 404 });
  const v = await viewer();
  if (!v.ok) return NextResponse.redirect(new URL("/", siteOrigin(req)));   // behind the site password, like everything else
  const link = new URL(req.url).searchParams.get("mode") === "link";
  if (link && !v.account) return new Response("Sign in first.", { status: 401 });
  const redirect = `${siteOrigin(req)}/api/account/oauth/${p}/callback`;
  const state = hold(null);
  const { url, verifier } = authorizeUrl(p, redirect, state);
  hold({ provider: p, verifier, redirect, link: link ? v.account!.id : null, letIn: v.ok }, state);
  return NextResponse.redirect(url);
}
