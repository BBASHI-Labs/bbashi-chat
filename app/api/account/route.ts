import { NextResponse } from "next/server";
import { viewer } from "@/lib/access";
import { deleteAccount, getSettings, identitiesOf, passkeysOf, passwordOk, saveSettings, setPassword, statsOf, viaOf, waysIn } from "@/lib/accounts";
import { emailToken, signOut, siteOrigin, take, validEmail } from "@/lib/auth";
import { accountByEmail } from "@/lib/accounts";
import { sendLink } from "@/lib/mail";
import { providers } from "@/lib/oauth";
import { publish } from "@/lib/events";
import { WAIT, accountTry, forget, from, mailTry, try1 } from "@/lib/limit";
import { cookies } from "next/headers";
import { isSiteOwner } from "@/lib/access";
import { SESSION_COOKIE, endOtherSessions } from "@/lib/accounts";
import { kickEverywhere } from "@/lib/livekit";
import { listChannels } from "@/lib/db";
import { site } from "@/lib/site";

// Your account: what Settings shows (GET), your synced settings and password/email changes (PATCH),
// and deleting it (DELETE). Guests get { account: null } and which sign-in buttons exist.
export async function GET() {
  const v = await viewer();
  const base = { providers: providers(), letIn: v.ok };
  if (!v.account) return NextResponse.json({ account: null, ...base });
  const a = v.account;
  return NextResponse.json({
    account: { id: a.id, name: a.name, email: a.email, emailOk: a.emailOk, hasPassword: a.hasPassword, created: a.created },
    settings: getSettings(a.id), passkeys: passkeysOf(a.id).map((p) => ({ id: p.id, label: p.label, created: p.created })),
    linked: identitiesOf(a.id), via: viaOf(a.id), resetting: !!take(`reset:${a.id}`, true), stats: statsOf(a.id), ...base,
  });
}

export async function PATCH(req: Request) {
  const v = await viewer();
  if (!v.account) return new Response("Sign in first.", { status: 401 });
  const a = v.account;
  const body = await req.json().catch(() => ({}));
  if (body.settings) return NextResponse.json({ at: saveSettings(a.id, body.settings) });
  if ("password" in body) {
    const pw = body.password === null ? null : String(body.password ?? "");
    const resetting = !!take(`reset:${a.id}`, true);   // came in by a "forgot password" link in the last 15 minutes
    if (a.hasPassword && !resetting) {   // changing or removing one needs the current one
      if (!accountTry(req, String(a.id))) return new Response(WAIT, { status: 429 });
      if (!passwordOk(a.id, String(body.current ?? ""))) return new Response("Your current password isn't right.", { status: 403 });
      forget(`account:${from(req)}:${a.id}`);
    }
    if (pw === null) {
      if (waysIn(a.id) <= 1) return new Response("That's your only way to sign in: add a passkey or email first.", { status: 400 });
      setPassword(a.id, null);
    } else {
      if (pw.length < 8) return new Response("Use at least 8 characters.", { status: 400 });
      setPassword(a.id, pw);
      if (resetting) take(`reset:${a.id}`);
    }
    // a new password is often there to get someone out: every other device has to sign in again
    endOtherSessions(a.id, (await cookies()).get(SESSION_COOKIE)?.value);
    publish({ type: "channels" });   // their open pages notice
    return NextResponse.json({ ok: true });
  }
  if ("email" in body) {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!validEmail(email)) return new Response("That doesn't look like an email address.", { status: 400 });
    const other = accountByEmail(email);
    if (other && other.id !== a.id) return new Response("That email belongs to another account.", { status: 409 });
    if (!try1("mailby:" + a.id, 5, 600_000) || !mailTry(req, email)) return new Response(WAIT, { status: 429 });
    const link = `${siteOrigin(req)}/auth/email?t=${emailToken(email, "verify", { account: a.id })}`;
    try {
      const dev = await sendLink(email, `Confirm your email for ${site().name}`, `Confirm this address for ${a.name}'s account, so you can sign in with an email link.`, "Confirm my email", link);
      return NextResponse.json({ sent: true, ...(dev ? { devLink: dev } : {}) });
    } catch (e) { return new Response((e as Error).message || "Couldn't send the email.", { status: 503 }); }
  }
  return new Response("Nothing to change.", { status: 400 });
}

export async function DELETE(req: Request) {
  const v = await viewer();
  if (!v.account) return new Response("Sign in first.", { status: 401 });
  if ((await req.json().catch(() => ({}))).confirm !== v.account.name) return new Response("Type your name to confirm.", { status: 400 });
  if (isSiteOwner(v.account)) return new Response("You run this chat, so your account can't be deleted here: the chat would have no owner.", { status: 400 });
  deleteAccount(v.account.id);
  await kickEverywhere(listChannels().map((c) => c.id), `a${v.account.id}`);
  publish({ type: "ranks" });
  return signOut(NextResponse.json({ ok: true }));
}
