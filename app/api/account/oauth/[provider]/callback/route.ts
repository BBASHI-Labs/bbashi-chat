import { NextResponse } from "next/server";
import { accountById, identityAccount, linkIdentity } from "@/lib/accounts";
import { cookies } from "next/headers";
import { PENDING_COOKIE, TRIP_COOKIE, hold, signIn, siteOrigin, take, tripOf } from "@/lib/auth";
import { smallText } from "@/lib/limit";
import { finish, isProvider, LABEL, type Provider } from "@/lib/oauth";
import { isHttps } from "@/lib/access";

// Back from the provider. Known → signed in. From Settings → linked. New and let in → pick a name
// (the half-made account waits in memory for 15 minutes, keyed by the lvc_pending cookie).
type State = { provider: Provider; verifier: string; redirect: string; link: number | null; letIn: boolean };


async function handle(req: Request, provider: string, params: URLSearchParams) {
  const home = (q = "") => NextResponse.redirect(`${siteOrigin(req)}/${q}`, 303);
  const fail = (msg: string) => home(`?signin_error=${encodeURIComponent(msg)}`);
  if (!isProvider(provider)) return fail("Unknown sign-in.");
  const state = params.get("state") ?? "";
  if ((await cookies()).get(TRIP_COOKIE)?.value !== tripOf(state)) return fail("That sign-in was started somewhere else. Try again here.");
  const st = take<State>(state);
  if (!st || st.provider !== provider) return fail("That sign-in took too long. Try again.");
  if (params.get("error")) return fail(`${LABEL[provider]} sign-in was cancelled.`);
  let prof;
  try { prof = await finish(provider, params.get("code") ?? "", st.redirect, st.verifier, params.get("user") ?? undefined); }
  catch (e) { return fail((e as Error).message); }
  const known = identityAccount(provider, prof.subject);
  if (st.link) {
    if (known && known.id !== st.link) return fail(`That ${LABEL[provider]} account is already linked to ${known.name}.`);
    const a = accountById(st.link);
    if (!a) return fail("That account is gone.");
    linkIdentity(a.id, provider, prof.subject);
    return signIn(home(`?linked=${provider}`), req, a);
  }
  if (!st.letIn) return fail("Use the site password first.");
  if (known) return signIn(home(), req, known);
  const key = hold({ provider, subject: prof.subject, name: prof.name, picture: prof.picture });
  const res = home();
  res.cookies.set(PENDING_COOKIE, key, { httpOnly: true, sameSite: "lax", secure: isHttps(req), maxAge: 900, path: "/" });
  return res;
}

export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  return handle(req, (await ctx.params).provider, new URL(req.url).searchParams);
}
export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }) {   // Apple: form_post
  return handle(req, (await ctx.params).provider, new URLSearchParams((await smallText(req)) ?? ""));
}
