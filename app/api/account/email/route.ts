import { NextResponse } from "next/server";
import { cleanName, viewer } from "@/lib/access";
import { accountByEmail, accountById, createAccount, nameTaken, onlyByEmail, setEmail } from "@/lib/accounts";
import { emailToken, hold, letIn, signIn, siteOrigin, useEmailToken, validEmail } from "@/lib/auth";
import { sendLink } from "@/lib/mail";
import { WAIT, mailTry } from "@/lib/limit";
import { site } from "@/lib/site";

// Email links (lib/mail.ts).
//   { step: "start", mode: "signin", email }         a link that signs you in
//   { step: "start", mode: "signup", name, email }   a link that makes the account
//   { step: "finish", t }                            the link's page pressed "Sign in" (links are opened by a page with a
//                                                    button, so mail scanners that fetch links don't use them up)
export async function POST(req: Request) {
  // everything about accounts sits behind the site password (the link's page asks for it first if needed)
  if (!(await letIn())) return new Response("Use the site password first.", { status: 401 });
  const body = await req.json().catch(() => ({}));
  // "Continue with Email": is there an account for this address yet (and does it have a password)?
  if (body.step === "lookup") {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!validEmail(email)) return new Response("That doesn't look like an email address.", { status: 400 });
    const a = accountByEmail(email);
    return NextResponse.json({ exists: !!a, hasPassword: !!a?.hasPassword });
  }
  if (body.step === "start") {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!validEmail(email)) return new Response("That doesn't look like an email address.", { status: 400 });
    let t: string, subject: string, intro: string, button: string;
    if (body.mode === "signup") {
      const name = cleanName(body.name);
      if (!name) return new Response("Pick a name.", { status: 400 });
      if (nameTaken(name)) return new Response(`"${name}" already belongs to an account.`, { status: 409 });
      if (accountByEmail(email)) return new Response("That email already has an account: sign in instead.", { status: 409 });
      t = emailToken(email, "signup", { name });
      subject = `Make your ${site().name} account`; intro = `Press the button to make the account "${name}" and sign in.`; button = "Make my account";
    } else {
      // signin: a sign-in link; reset ("Forgot password?"): signs in and lets them pick a new password.
      // (The link proves the address, so it also confirms an address that wasn't confirmed yet.)
      const a = accountByEmail(email);
      if (!a) return new Response("No account has that email. Make one, or sign in another way.", { status: 404 });
      const reset = body.mode === "reset";
      t = emailToken(email, reset ? "reset" : "signin");
      subject = reset ? `Reset your ${site().name} password` : `Sign in to ${site().name}`;
      intro = reset ? `Press the button to sign in as ${a.name} and pick a new password.` : `Press the button to sign in as ${a.name}.`;
      button = reset ? "Pick a new password" : "Sign me in";
      if (!a.emailOk) intro += " This address wasn't confirmed yet, so any password or other sign-in set up before stops working.";
    }
    if (!mailTry(req, email)) return new Response(WAIT, { status: 429 });
    try {
      const dev = await sendLink(email, subject, intro, button, `${siteOrigin(req)}/auth/email?t=${t}`);
      return NextResponse.json({ sent: true, ...(dev ? { devLink: dev } : {}) });
    } catch (e) { return new Response((e as Error).message || "Couldn't send the email.", { status: 503 }); }
  }

  if (body.step === "finish") {
    const peek = useEmailToken(String(body.t ?? ""), true);
    // Confirming an address: only in a browser signed in to that account. Otherwise someone could make an account with
    // your address, and your click on "Confirm" would share it with them.
    if (peek?.purpose === "verify" && (await viewer()).account?.id !== peek.account)
      return new Response("First sign in to the account this address is for, in this browser. Then open the link again.", { status: 409 });
    const r = useEmailToken(String(body.t ?? ""));
    if (!r) return new Response("This link has been used or is too old. Ask for a new one.", { status: 400 });
    if (r.purpose === "signin" || r.purpose === "reset") {
      const a = accountByEmail(r.email);
      if (!a) return new Response("That account is gone.", { status: 404 });
      // The first proof that the address is theirs: whatever was set up before may be someone else's, who signed up with
      // this address. From here on only the address counts, until they add a password or another way in.
      if (!a.emailOk) { onlyByEmail(a.id); setEmail(a.id, r.email, true); }
      if (r.purpose === "reset") hold(true, `reset:${a.id}`);   // a new password without the old one, for 15 minutes
      return signIn(NextResponse.json({ ok: true, reset: r.purpose === "reset" }), req, a);
    }
    if (r.purpose === "signup") {
      if (nameTaken(r.name!)) return new Response(`"${r.name}" was taken in the meantime. Start again with another name.`, { status: 409 });
      if (accountByEmail(r.email)) return new Response("That email already has an account: sign in instead.", { status: 409 });
      return signIn(NextResponse.json({ ok: true }), req, createAccount(r.name!, { email: r.email, emailOk: true, via: "email" }));
    }
    const a = r.account ? accountById(r.account) : null;   // verify: an address added in Settings
    if (!a) return new Response("That account is gone.", { status: 404 });
    const other = accountByEmail(r.email);
    if (other && other.id !== a.id) return new Response("That email belongs to another account now.", { status: 409 });
    setEmail(a.id, r.email, true);
    return signIn(NextResponse.json({ ok: true, verified: true }), req, a);
  }
  return new Response("Unknown step.", { status: 400 });
}
