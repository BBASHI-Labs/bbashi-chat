import { NextResponse } from "next/server";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { cleanName, viewer } from "@/lib/access";
import { accountById, addPasskey, bumpPasskey, createAccount, nameTaken, passkey, passkeysOf, removePasskey, waysIn } from "@/lib/accounts";
import { hold, letIn, rpID, signIn, siteOrigin, take } from "@/lib/auth";
import { randomBytes } from "node:crypto";
import { site } from "@/lib/site";

// Passkeys (Face ID, fingerprint, Windows Hello, a phone). Two steps each:
//   { step: "options", mode: "signin" | "signup" | "add", name? }  -> options for the browser + a ticket
//   { step: "verify", ticket, response, label? }                   -> signed in / account made / passkey added
type Ticket = { mode: "signin" | "signup" | "add"; challenge: string; name?: string; account?: number; userID?: string };

function label(req: Request, given: unknown) {
  const s = String(given ?? "").trim().slice(0, 40);
  if (s) return s;
  const ua = req.headers.get("user-agent") ?? "";
  return /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android phone" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows PC" : /Linux|CrOS/.test(ua) ? "Computer" : "Passkey";
}

export async function POST(req: Request) {
  // everything about accounts sits behind the site password: strangers never get this far
  if (!(await letIn())) return new Response("Use the site password first.", { status: 401 });
  const body = await req.json().catch(() => ({}));
  const rp = rpID(req), origin = siteOrigin(req);
  if (body.step === "options") {
    const mode = body.mode;
    if (mode === "signin") {
      const opts = await generateAuthenticationOptions({ rpID: rp, userVerification: "preferred" });
      return NextResponse.json({ options: opts, ticket: hold({ mode, challenge: opts.challenge } satisfies Ticket) });
    }
    let name: string, account: number | undefined, exclude: { id: string }[] = [];
    if (mode === "signup") {
      name = cleanName(body.name);
      if (!name) return new Response("Pick a name.", { status: 400 });
      if (nameTaken(name)) return new Response(`"${name}" already belongs to an account.`, { status: 409 });
    } else if (mode === "add") {
      const v = await viewer();
      if (!v.account) return new Response("Sign in first.", { status: 401 });
      name = v.account.name; account = v.account.id;
      exclude = passkeysOf(account).map((p) => ({ id: p.id }));
    } else return new Response("Unknown step.", { status: 400 });
    const userID = randomBytes(16);
    const opts = await generateRegistrationOptions({
      rpName: site().name, rpID: rp, userName: name, userDisplayName: name, userID, attestationType: "none",
      excludeCredentials: exclude, authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
    });
    return NextResponse.json({ options: opts, ticket: hold({ mode, challenge: opts.challenge, name, account } satisfies Ticket) });
  }

  if (body.step === "verify") {
    const t = take<Ticket>(body.ticket);
    if (!t) return new Response("That took too long. Try again.", { status: 400 });
    try {
      if (t.mode === "signin") {
        const pk = passkey(String(body.response?.id ?? ""));
        if (!pk) return new Response("This passkey isn't known here (was it removed?).", { status: 404 });
        const r = await verifyAuthenticationResponse({ response: body.response, expectedChallenge: t.challenge, expectedOrigin: origin, expectedRPID: rp,
          credential: { id: pk.id, publicKey: pk.pubkey as Uint8Array<ArrayBuffer>, counter: pk.counter, transports: pk.transports as never } });
        if (!r.verified) return new Response("That passkey didn't check out.", { status: 401 });
        bumpPasskey(pk.id, r.authenticationInfo.newCounter);
        const a = accountById(pk.account);
        if (!a) return new Response("That account is gone.", { status: 404 });
        return signIn(NextResponse.json({ ok: true }), req, a);
      }
      const r = await verifyRegistrationResponse({ response: body.response, expectedChallenge: t.challenge, expectedOrigin: origin, expectedRPID: rp });
      if (!r.verified) return new Response("That passkey didn't check out.", { status: 400 });
      const c = r.registrationInfo.credential;
      if (t.mode === "signup") {
        if (nameTaken(t.name!)) return new Response(`"${t.name}" was just taken.`, { status: 409 });
        const a = createAccount(t.name!, { via: "passkey" });
        addPasskey({ id: c.id, account: a.id, pubkey: c.publicKey, counter: c.counter, transports: c.transports ?? [], label: label(req, body.label) });
        return signIn(NextResponse.json({ ok: true }), req, a);
      }
      const v = await viewer();
      if (!v.account || v.account.id !== t.account) return new Response("Sign in first.", { status: 401 });
      addPasskey({ id: c.id, account: t.account, pubkey: c.publicKey, counter: c.counter, transports: c.transports ?? [], label: label(req, body.label) });
      return NextResponse.json({ ok: true });
    } catch (e) {
      return new Response(`Passkey problem: ${(e as Error).message}`, { status: 400 });
    }
  }
  return new Response("Unknown step.", { status: 400 });
}

export async function DELETE(req: Request) {
  const v = await viewer();
  if (!v.account) return new Response("Sign in first.", { status: 401 });
  if (waysIn(v.account.id) <= 1) return new Response("That's your only way to sign in: add a password or email first.", { status: 400 });
  removePasskey(v.account.id, String((await req.json().catch(() => ({}))).id ?? ""));
  return NextResponse.json({ ok: true });
}
