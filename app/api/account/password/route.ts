import { NextResponse } from "next/server";
import { cleanName } from "@/lib/access";
import { accountByEmail, accountByName, createAccount, nameTaken, passwordOk } from "@/lib/accounts";
import { emailToken, letIn, signIn, siteOrigin, validEmail } from "@/lib/auth";
import { sendLink } from "@/lib/mail";
import { WAIT, accountTry, forget, from, mailTry } from "@/lib/limit";
import { site } from "@/lib/site";

// Name (or email) + password. { mode: "signup", name, password } makes an account ; { mode: "signin", login, password } signs in.
// Both only for people who got past the site password. Wrong tries slow down.
export async function POST(req: Request) {
  // everything about accounts sits behind the site password: strangers never get this far
  if (!(await letIn())) return new Response("Use the site password first.", { status: 401 });
  const body = await req.json().catch(() => ({}));
  const pw = String(body.password ?? "");
  if (body.mode === "signup") {
    const name = cleanName(body.name);
    if (!name) return new Response("Pick a name.", { status: 400 });
    if (nameTaken(name)) return new Response(`"${name}" already belongs to an account.`, { status: 409 });
    if (pw.length < 8) return new Response("Use at least 8 characters for the password.", { status: 400 });
    // signing up with an email address: it's stored now and confirmed by the link we send (a sign-in or
    // "forgot password" link confirms it too)
    const email = String(body.email ?? "").trim().toLowerCase();
    if (email && !validEmail(email)) return new Response("That doesn't look like an email address.", { status: 400 });
    if (email && accountByEmail(email)) return new Response("That email already has an account: sign in instead.", { status: 409 });
    if (email && !mailTry(req, email)) return new Response(WAIT, { status: 429 });
    const a = createAccount(name, { password: pw, via: email ? "email" : "password", ...(email ? { email } : {}) });
    if (email) {
      try { await sendLink(email, `Confirm your email for ${site().name}`, `Welcome, ${name}! Confirm this address so you can sign in with it and reset your password if you forget it.`,
        "Confirm my email", `${siteOrigin(req)}/auth/email?t=${emailToken(email, "verify", { account: a.id })}`); } catch { /* the account works anyway */ }
    }
    return signIn(NextResponse.json({ ok: true }), req, a);
  }
  const login = String(body.login ?? "").trim().slice(0, 300);
  const a = validEmail(login) ? accountByEmail(login) : accountByName(login);
  const who = String(a?.id ?? "nobody");
  if (!accountTry(req, who)) return new Response(WAIT, { status: 429 });
  if (!a || !passwordOk(a.id, pw)) return new Response("That name and password don't match.", { status: 401 });
  forget(`account:${from(req)}:${who}`);
  return signIn(NextResponse.json({ ok: true }), req, a);
}
