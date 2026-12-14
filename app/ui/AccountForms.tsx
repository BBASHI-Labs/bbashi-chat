"use client";
import { errText } from "./errText";
import { useEffect, useState } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { NameForm } from "./NameForm";
import { Info } from "./Info";
import { Icon } from "./icons";

// The front door's account side (accounts are optional; see lib/accounts.ts):
//   Who          step 2 after the site password: Guest (a name, as before) or Account (sign in / make one)
//   SignInOnly   on the password page: people with an account don't need the site password
//   FinishForm   after "Continue with Discord/…" for someone new: pick the name
export type P = "discord" | "google" | "apple" | "microsoft";
export const LABEL: Record<P, string> = { discord: "Discord", google: "Google", apple: "Apple", microsoft: "Microsoft" };

export function ProviderIcon({ p }: { p: P }) {
  if (p === "discord") return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="#5865F2" d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18a19.9 19.9 0 0 0 6 3l1.3-2.1a13 13 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.8 19.8 0 0 0 6-3c.5-5.1-.8-9.6-3.6-13.6ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z"/></svg>;
  if (p === "google") return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8Z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3a7.2 7.2 0 0 1-10.8-3.8h-4v3.1A12 12 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1A7.2 7.2 0 0 1 12 4.8Z"/></svg>;
  if (p === "apple") return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="currentColor" d="M16.4 12.7c0-2.6 2.1-3.8 2.2-3.9a4.8 4.8 0 0 0-3.8-2c-1.6-.2-3.1.9-3.9.9s-2-.9-3.4-.9a5 5 0 0 0-4.2 2.6c-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6s1.8-.8 3.3-.8 2 .8 3.4.8 2.2-1.3 3.1-2.5a10 10 0 0 0 1.4-2.9 4.5 4.5 0 0 1-2.6-4.1ZM13.9 5.1A4.4 4.4 0 0 0 15 1.9a4.6 4.6 0 0 0-3 1.5 4.2 4.2 0 0 0-1.1 3.1 3.8 3.8 0 0 0 3-1.4Z"/></svg>;
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="#F25022" d="M1 1h10v10H1z"/><path fill="#7FBA00" d="M13 1h10v10H13z"/><path fill="#00A4EF" d="M1 13h10v10H1z"/><path fill="#FFB900" d="M13 13h10v10H13z"/></svg>;
}

async function post(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await errText(r));
  return r.json();
}

/** Discord / Google / Apple / Microsoft as a compact 2×2 grid. */
function Providers({ list }: { list: P[] }) {
  if (!list.length) return null;
  return <div className="sso-grid">{list.map((p) => <a key={p} className="btn sso" href={`/api/account/oauth/${p}`} aria-label={`Continue with ${LABEL[p]}`}><ProviderIcon p={p} />{LABEL[p]}</a>)}</div>;
}

/** Passkeys work here? (checked after load, so the server's page and the browser's agree) */
function usePasskeys() {
  const [ok, setOk] = useState(false);
  useEffect(() => { setOk(browserSupportsWebAuthn()); }, []);
  return ok;
}

export function useProviders(): P[] {
  const [list, setList] = useState<P[]>([]);
  useEffect(() => { fetch("/api/account").then((r) => r.json()).then((j) => setList(j.providers ?? [])).catch(() => {}); }, []);
  return list;
}

async function passkeySignIn() {
  const { options, ticket } = await post("/api/account/passkey", { step: "options", mode: "signin" });
  const response = await startAuthentication({ optionsJSON: options });
  await post("/api/account/passkey", { step: "verify", ticket, response });
}
const passkeyError = (e: unknown) => {
  const m = (e as Error).message || "";
  return (e as Error).name === "NotAllowedError" || /cancel|not allowed/i.test(m) ? "Passkey cancelled." : m;
};

/** One panel for signing in and joining. Pick Discord/Google/Apple/Microsoft, Email, or a passkey.
 *  Email asks for the address, then: known → its password (or "Forgot password?"), new → name + password. */
type Step = "home" | "email" | "password" | "new" | "name" | "sent";
export function AccountPanel({ list, initialName = "" }: { list: P[]; initialName?: string }) {
  const [step, setStep] = useState<Step>("home");
  const [email, setEmail] = useState("");
  const [name, setName] = useState(initialName);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState({ what: "", devLink: "" });
  const pk = usePasskeys();
  const go = (s: Step) => { setErr(""); setStep(s); };
  const run = async (f: () => Promise<unknown>, reload = true) => {
    setBusy(true); setErr("");
    try { await f(); if (reload) location.replace("/"); else setBusy(false); } catch (e) { setErr(passkeyError(e)); setBusy(false); }
  };
  const mail = (mode: "signin" | "reset", what: string) => run(async () => {
    const j = await post("/api/account/email", { step: "start", mode, email });
    setSent({ what, devLink: j.devLink ?? "" }); setStep("sent");
  }, false);
  const back = <button type="button" className="link back-link" onClick={() => go(step === "password" || step === "new" ? "email" : "home")}><Icon name="left" size={14} /> Back</button>;

  if (step === "sent") return (
    <div className="gate-form compact">
      <p className="lead">{sent.what} <b>{email}</b>. It works once, for 15 minutes, on any device.</p>
      {sent.devLink && <a className="btn big" href={sent.devLink}>Open the link (dev: no mail set up)</a>}
      <button type="button" className="link center" onClick={() => go("home")}>Back</button>
    </div>
  );

  return (
    <form className="gate-form compact" onSubmit={(e) => {
      e.preventDefault();
      if (step === "email") void run(async () => {
        const j = await post("/api/account/email", { step: "lookup", email });
        if (!j.exists) { setStep("new"); return; }
        if (j.hasPassword) { setStep("password"); return; }
        await mail("signin", "We sent a sign-in link to");
      }, false);
      if (step === "password") void run(() => post("/api/account/password", { mode: "signin", login: email, password: pw }));
      if (step === "new") void run(() => post("/api/account/password", { mode: "signup", name, password: pw, email }));
      if (step === "name") void run(() => post("/api/account/password", { mode: "signin", login: name, password: pw }));
    }}>
      {step === "home" && <>
        <div className="sso-grid">
          {list.map((p) => <a key={p} className="btn sso" href={`/api/account/oauth/${p}`} aria-label={`Continue with ${LABEL[p]}`}><ProviderIcon p={p} />{LABEL[p]}</a>)}
          <button type="button" className="btn sso" onClick={() => go("email")}><Icon name="mail" size={18} />Email</button>
          {pk && <button type="button" className="btn sso" disabled={busy} onClick={() => run(passkeySignIn)}><Icon name="key" size={18} />Passkey</button>}
        </div>
        <p className="gate-links"><button type="button" className="link" onClick={() => go("name")}>Made your account with just a name? Sign in here</button></p>
      </>}

      {step === "email" && <>
        {back}
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email" autoComplete="email" aria-label="Your email" autoFocus />
        <button className="btn primary big" disabled={!email.includes("@") || busy}>Continue</button>
      </>}

      {step === "password" && <>
        {back}
        <p className="lead small">Welcome back, <b>{email}</b></p>
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoComplete="current-password" aria-label="Password" autoFocus />
        <button className="btn primary big" disabled={!pw || busy}>Sign in</button>
        <p className="gate-links"><button type="button" className="link" onClick={() => mail("reset", "We sent a link to pick a new password to")}>Forgot password?</button>
          {" · "}<button type="button" className="link" onClick={() => mail("signin", "We sent a sign-in link to")}>Email me a sign-in link</button></p>
      </>}

      {step === "new" && <>
        {back}
        <p className="lead small">New here: make your account for <b>{email}</b></p>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} placeholder="Your name (what friends see)" autoComplete="nickname" aria-label="Your name" autoFocus />
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password (8 or more characters)" autoComplete="new-password" aria-label="New password" />
        <button className="btn primary big" disabled={!name.trim() || pw.length < 8 || busy}>Make my account</button>
        {pk && <p className="gate-links"><button type="button" className="link" disabled={!name.trim() || busy} onClick={() => run(async () => {
          const { options, ticket } = await post("/api/account/passkey", { step: "options", mode: "signup", name });
          const response = await startRegistration({ optionsJSON: options });
          await post("/api/account/passkey", { step: "verify", ticket, response });
        })}>No password: use a passkey instead</button></p>}
      </>}

      {step === "name" && <>
        {back}
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your account name" autoComplete="username" aria-label="Account name" autoFocus />
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoComplete="current-password" aria-label="Password" />
        <button className="btn primary big" disabled={!name.trim() || !pw || busy}>Sign in</button>
      </>}
      <p className="error" role="status">{err}</p>
    </form>
  );
}

/** Step 2 after the site password: a guest name, or an account. */
export function Who({ taken, error }: { taken: string; error: string }) {
  const list = useProviders();
  const [tab, setTab] = useState<"guest" | "account">(taken || error ? "account" : "guest");
  return (
    <>
      <p className="lead">{taken ? <>&ldquo;{taken}&rdquo; now belongs to an account. Sign in to it, or carry on as a guest with another name.</> : "Who's this?"}</p>
      <div className="seg gate-tabs" role="group" aria-label="Guest or account">
        <button aria-pressed={tab === "guest"} onClick={() => setTab("guest")}>Guest</button>
        <button aria-pressed={tab !== "guest"} onClick={() => setTab("account")}>Account</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {tab === "guest" && <>
        <NameForm />
        <p className="hint gate-note"><button className="link" onClick={() => setTab("account")}>Make an account</button>
          <Info label="Guest or account">Guests aren&apos;t saved anywhere. An account keeps your name for you, takes your settings to every device and earns a rank.</Info></p>
      </>}
      {tab === "account" && <AccountPanel list={list} />}
    </>
  );
}

/** New via Discord/Google/…: pick the name, then the account is made. */
export function FinishForm() {
  const [name, setName] = useState("");
  const [from, setFrom] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/account/finish").then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) { setName(j.name ?? ""); setFrom(LABEL[j.provider as P] ?? ""); } }).catch(() => {});
  }, []);
  return (
    <form className="gate-form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      try { await post("/api/account/finish", { name }); location.replace("/"); } catch (x) { setErr((x as Error).message); setBusy(false); }
    }}>
      <p className="lead">{from ? `Signed in with ${from}. ` : ""}What should your friends call you?</p>
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} placeholder="Your name" aria-label="Account name" autoFocus />
      <button className="btn primary big" disabled={!name.trim() || busy}>Make my account</button>
      <button type="button" className="link center" onClick={async () => { await fetch("/api/account/finish", { method: "DELETE" }); location.replace("/"); }}>Cancel</button>
      <p className="error" role="status">{err}</p>
    </form>
  );
}
