"use client";
// Your profile's account parts. part "you": who you are, rank and sign out (guests: what an account gives, and
// sign in or join right here). part "account": the ways you sign in (password, passkeys, email, linked
// Discord/Google/…) and delete.
import { errText } from "./errText";
import { useCallback, useEffect, useState } from "react";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import { AccountPanel, LABEL, ProviderIcon, useProviders, type P } from "./AccountForms";
import { Badge, hours, RANK_NAMES } from "./rank";
import { RANKS, VOICE_PER_HOUR, PER_DAY, PER_MESSAGE, MESSAGES_A_DAY } from "@/lib/ranks";
import { Icon } from "./icons";
import { Info } from "./Info";
import { AgreeLine } from "./LegalLinks";

type Info = {
  account: { id: number; name: string; email: string | null; emailOk: boolean; hasPassword: boolean } | null;
  passkeys?: { id: string; label: string; created: number }[]; linked?: string[]; providers: P[]; via?: string | null;
  resetting?: boolean;
  stats?: { rank: number; rankName: string; next: string | null; progress: number; voiceS: number; days: number; messages: number; points: number };
};

async function call(method: string, url: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(await errText(r));
  return r.json();
}

const VIA: Record<string, string> = { discord: "Discord", google: "Google", apple: "Apple", microsoft: "Microsoft", passkey: "Passkey", email: "Email", password: "Password" };

export function AccountSettings({ me, signedIn, part, onResetting }: { me: string; signedIn: boolean; part: "you" | "account"; onResetting?: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState<"" | "make" | "signin" | "security" | "password" | "email">("");
  const [pw, setPw] = useState({ current: "", next: "" });
  const [email, setEmail] = useState("");
  const [deleting, setDeleting] = useState(false);   // "Delete account" asked inline
  const [confirmName, setConfirmName] = useState("");
  const [dropPk, setDropPk] = useState("");           // passkey asked "remove?" inline
  const list = useProviders();
  const load = useCallback(() => { fetch("/api/account").then((r) => r.json()).then(setInfo).catch(() => {}); }, []);
  useEffect(load, [load]);
  // came in by a "forgot password" link: straight to picking a new one (the old one isn't needed)
  useEffect(() => { if (info?.resetting) { setOpen("password"); setMsg("Pick a new password."); onResetting?.(); } }, [info?.resetting]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (f: () => Promise<unknown>, ok = "") => { setMsg(""); try { await f(); setMsg(ok); load(); return true; } catch (e) { setMsg((e as Error).message); return false; } };

  if (!signedIn) return (
    <div className="group account">
      <p className="acct-guest">You&apos;re a guest. An account keeps the name <b>{me}</b> for you, takes your settings to your other devices, lets you make channels and earns a rank. Your messages so far count towards it.</p>
      {open === "" && <>
        <button className="btn primary" onClick={() => setOpen("signin")}>Sign in or join</button>
      </>}
      {(open === "make" || open === "signin") && <div className="inline-gate"><AccountPanel list={list} initialName={me} /><AgreeLine /></div>}
    </div>
  );

  const a = info?.account, s = info?.stats;
  if (!a) return <div className="group account"><small className="hint">Loading…</small></div>;
  const pk = info.passkeys ?? [];
  const via = info.via ?? (a.email ? "email" : "password");
  const isProvider = (["discord", "google", "apple", "microsoft"] as string[]).includes(via);
  const linked = (info.linked ?? []) as P[];
  if (part === "you") return (
    <div className="group account">
      {s && <RankCard s={s} />}
      <small className="hint">Your settings (theme, push to talk, volumes…) follow you to every device you sign in on.</small>
      <div className="acct-row acct-actions">
        <button className="btn" onClick={async () => { await fetch("/api/account/signout", { method: "POST" }); location.replace("/"); }}>Sign out</button>
      </div>
      {msg && <small className="hint" role="status">{msg}</small>}
    </div>
  );

  // part "account": password, passkeys, email, other ways in, delete
  return (
    <div className="group account">
      {<div className="sec">
        {/* how you signed up: the address for email, else Discord/Google/…, a passkey or a name and password */}
        <div className="acct-row acct-via-row"><span>{isProvider ? <ProviderIcon p={via as P} /> : <Icon name={via === "passkey" ? "key" : via === "email" ? "mail" : "user"} size={15} />}
          {via === "email" && a.email ? a.email : isProvider ? LABEL[via as P] : via === "passkey" ? "Passkey" : a.name}</span><small>Signed in with</small></div>
        <div className="acct-row"><span><Icon name="lock" size={15} /> Password</span><button className="link" onClick={() => setOpen(open === "password" ? "" : "password")}>{a.hasPassword ? "Change" : "Set one"}</button></div>
        {open === "password" && <form className="acct-form" onSubmit={async (e) => { e.preventDefault(); if (await act(() => call("PATCH", "/api/account", { password: pw.next, current: pw.current }), "Password saved.")) { setOpen(""); setPw({ current: "", next: "" }); } }}>
          {a.hasPassword && !info.resetting && <input type="password" placeholder="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />}
          <input type="password" placeholder="New password (8 or more)" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          <button className="btn primary" disabled={pw.next.length < 8}>Save password</button>
        </form>}

        <div className="acct-row"><span><Icon name="key" size={15} /> Passkeys</span><span>
          {pk.map((k) => <span key={k.id} className="chip">{k.label}
            {dropPk === k.id
              ? <><button className="x yes" aria-label={`Yes, remove passkey ${k.label}`} title="Remove" onClick={() => { setDropPk(""); void act(() => call("DELETE", "/api/account/passkey", { id: k.id })); }}><Icon name="check" size={12} /></button>
                  <button className="x" aria-label="Keep it" title="Keep" onClick={() => setDropPk("")}>↩</button></>
              : <button className="x" aria-label={`Remove passkey ${k.label}`} title="Remove" onClick={() => setDropPk(k.id)}>×</button>}</span>)}
          {browserSupportsWebAuthn() && <button className="link" onClick={() => act(async () => {
            const { options, ticket } = await call("POST", "/api/account/passkey", { step: "options", mode: "add" });
            await call("POST", "/api/account/passkey", { step: "verify", ticket, response: await startRegistration({ optionsJSON: options }) });
          }, "Passkey added.")}>Add</button>}
        </span></div>

        {!(via === "email" && a.email) && <div className="acct-row"><span><Icon name="mail" size={15} /> Email</span>{a.email ? <small>{a.email}</small> : <button className="link" onClick={() => setOpen(open === "email" ? "" : "email")}>Add</button>}</div>}
        {open === "email" && <form className="acct-form" onSubmit={async (e) => { e.preventDefault(); if (await act(() => call("PATCH", "/api/account", { email }), `We sent a link to ${email}: open it to confirm.`)) setOpen(""); }}>
          <input type="email" placeholder="Your email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn primary" disabled={!email.includes("@")}>Send a confirm link</button>
        </form>}

        {info.providers.length > 0 && <div className="acct-row link-row"><span><Icon name="invite" size={15} /> Also sign in with</span><span className="link-icons">
          {info.providers.map((p) => linked.includes(p)
            ? <span key={p} className="li on" title={`${LABEL[p]}: linked`}><ProviderIcon p={p} /></span>
            : <a key={p} className="li" href={`/api/account/oauth/${p}?mode=link`} title={`Link ${LABEL[p]}`} aria-label={`Link ${LABEL[p]}`}><ProviderIcon p={p} /></a>)}
        </span></div>}

        {!deleting && <button className="link del-link quiet" onClick={() => { setDeleting(true); setConfirmName(""); }}>Delete account…</button>}
        {deleting && <form className="acct-form danger-zone" onSubmit={async (e) => { e.preventDefault(); if (await act(() => call("DELETE", "/api/account", { confirm: confirmName }))) location.replace("/"); }}>
          <small className="hint">Your messages stay; your rank, settings and sign-ins go. Type <b>{a.name}</b> to confirm.</small>
          <input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoFocus aria-label="Type your name to confirm" placeholder={a.name} />
          <div className="acct-buttons">
            <button className="btn danger" disabled={confirmName !== a.name}>Delete for good</button>
            <button type="button" className="btn" onClick={() => setDeleting(false)}>Keep it</button>
          </div>
        </form>}
      </div>}
      {msg && <small className="hint" role="status">{msg}</small>}
    </div>
  );
}

/** Your rank, explained: where you are, how far to the next one, what counts, and the whole ladder. */
function RankCard({ s }: { s: NonNullable<Info["stats"]> }) {
  const [ladder, setLadder] = useState(false);
  const toNext = s.next ? Math.max(1, RANKS[s.rank + 1].at - s.points) : 0;
  return (
    <div className="rank-card">
      <div className="rank-head">
        <span className="rank-title"><Badge rank={s.rank} big /><b>{s.rankName}</b></span>
        <small>Rank {s.rank + 1} of {RANKS.length}</small>
      </div>
      {s.next ? <>
        <div className="rank-bar" role="progressbar" aria-valuenow={Math.round(s.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`On the way to ${s.next}`}>
          <span style={{ width: `${Math.round(s.progress * 100)}%` }} /></div>
        <small className="rank-next">{toNext} more {toNext === 1 ? "point" : "points"} to <b>{s.next}</b></small>
      </> : <small className="rank-next">The top rank. Nothing left to climb.</small>}
      <div className="rank-stats">
        <span><b>{hours(s.voiceS)}</b><small>in voice</small></span>
        <span><b>{s.days}</b><small>{s.days === 1 ? "day here" : "days here"}</small></span>
        <span><b>{s.messages}</b><small>{s.messages === 1 ? "message" : "messages"}</small></span>
      </div>
      <p className="rank-how">
        <b>How you climb:</b> {VOICE_PER_HOUR} points an hour in voice with friends, {PER_DAY} for each day you come by,
        {" "}{PER_MESSAGE} a message (up to {MESSAGES_A_DAY} a day). Everyone sees your rank as the little badge next to your name.
      </p>
      <button className="link rank-toggle" aria-expanded={ladder} onClick={() => setLadder(!ladder)}>{ladder ? "Hide the ranks" : "See all ranks"} <Icon name="down" size={13} /></button>
      {ladder && <ol className="rank-ladder">
        {RANKS.map((r, i) => (
          <li key={r.name} className={i === s.rank ? "here" : i < s.rank ? "done" : undefined}>
            <Badge rank={i} /><span className="rl-name">{RANK_NAMES[i]}</span><small>{i === s.rank ? "you" : `${r.at} pts`}</small>
          </li>))}
      </ol>}
    </div>
  );
}
