"use client";
// A private room's guests, for its owner: "Invite a guest" (their name and how long), then a link and a 6-digit code to
// send them; who has a pass, when they were last here, a new code (another device of theirs) and Remove (out at once).
import { useCallback, useEffect, useState } from "react";
import type { Channel } from "@/lib/db";
import type { GuestPass } from "@/lib/guests";
import { errText } from "./errText";
import { Avatar, Icon } from "./icons";
import { site } from "@/lib/site";

const LENGTHS: [number, string][] = [[1, "Today"], [7, "7 days"], [30, "30 days"], [0, "Until I remove it"]];
const day = (t: number) => new Date(t).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 2 ? "here now" : m < 60 ? `last here ${m} min ago` : m < 1440 ? `last here ${Math.round(m / 60)} h ago` : `last here ${day(t)}`;
};

export function Guests({ channel, onChange }: { channel: Channel; onChange: () => void }) {
  const url = `/api/channels/${channel.id}/guests`;
  const [list, setList] = useState<GuestPass[] | null>(null);
  const [form, setForm] = useState(false);
  const [name, setName] = useState("");
  const [days, setDays] = useState(7);
  const [made, setMade] = useState<{ name: string; link: string; code: string; until: number | null } | null>(null);
  const [copied, setCopied] = useState("");
  const [sure, setSure] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => { const r = await fetch(url); if (r.ok) setList((await r.json()).guests); }, [url]);
  useEffect(() => { void load(); }, [load]);

  const post = async (body: object) => {
    setErr("");
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { setErr(await errText(r)); return null; }
    void load(); onChange();
    return r.status === 204 ? {} : r.json();
  };
  const create = async () => {
    const j = await post({ create: { name: name.trim(), days } });
    if (j) { setMade({ name: name.trim(), link: location.origin + j.link, code: j.code, until: j.expires }); setName(""); setForm(false); }
  };
  const message = (m: NonNullable<typeof made>) =>
    `Hi ${m.name.split(" ")[0]}, you're invited to "${channel.name}" on ${site().name}.\n\n1. Open: ${m.link}\n2. Type this code: ${m.code.slice(0, 3)} ${m.code.slice(3)}\n\n`
    + `No account or app needed; it works in your browser.${m.until ? ` The invitation works until ${day(m.until)}.` : ""}`;
  const copy = async (what: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 1500); }
    catch { setErr("Copy didn't work: select the text and copy it."); }
  };
  const live = (list ?? []).filter((g) => !g.revoked && (!g.expires || g.expires > Date.now()));
  const ended = (list ?? []).filter((g) => !live.includes(g)).slice(0, 3);

  return (
    <div className="guest-list">
      <div className="guest-head"><span className="dev-title">Guests</span>
        {!form && !made && <button className="btn" onClick={() => setForm(true)}><Icon name="plus" size={14} /> Invite a guest</button>}</div>
      <p className="hint">Guests come in with a link and a code: no account, no site password. They only see this room.</p>

      {form && <div className="guest-form">
        <label>Their name<input autoFocus maxLength={32} value={name} onChange={(e) => setName(e.target.value)} placeholder="Anna Keller (Acme)"
          onKeyDown={(e) => { if (e.key === "Enter" && name.trim().length > 1) void create(); }} /></label>
        <span className="guest-len-label">The invitation works for</span>
        <div className="guest-len" role="group" aria-label="How long">
          {LENGTHS.map(([d, l]) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{l}</button>)}
        </div>
        <div className="guest-form-btns"><button className="link" onClick={() => setForm(false)}>Cancel</button>
          <button className="btn primary" disabled={name.trim().length < 2} onClick={() => void create()}>Make the invitation</button></div>
      </div>}

      {made && <div className="guest-made" role="status">
        <b>Send this to {made.name}</b>
        <code className="guest-link">{made.link.replace(/^https?:\/\//, "")}</code>
        <div className="guest-code-big" aria-label={`Code ${made.code}`}>{made.code.slice(0, 3)} {made.code.slice(3)}</div>
        <small>The code works once, on the first device that uses it, and is shown only now.</small>
        <div className="guest-form-btns">
          <button className="btn primary" onClick={() => void copy("msg", message(made))}>{copied === "msg" ? "Copied" : "Copy invitation"}</button>
          <button className="btn" onClick={() => void copy("link", made.link)}>{copied === "link" ? "Copied" : "Link only"}</button>
          <button className="btn" onClick={() => void copy("code", made.code)}>{copied === "code" ? "Copied" : "Code only"}</button>
          <button className="link" onClick={() => setMade(null)}>Done</button>
        </div>
      </div>}

      {live.map((g) => (
        <div key={g.id} className="guest-row">
          <Avatar name={g.name} size={26} />
          <span className="who">{g.name}<small>
            {g.expires ? `until ${day(g.expires)}` : "until you remove it"}
            {" · "}{g.devices === 0 ? "hasn't come in yet" : g.last ? ago(g.last) : "came in"}
            {g.devices > 1 ? ` · on ${g.devices} devices` : ""}{g.codeWaiting && g.devices > 0 ? " · new code waiting" : ""}</small></span>
          {sure === g.id ? <span className="confirm-inline">Remove?
              <button className="btn danger" onClick={async () => { setSure(null); await post({ remove: g.id }); }}>Remove</button>
              <button className="link" onClick={() => setSure(null)}>Keep</button></span>
            : <span className="member-tools">
              <button className="icon-btn" title="A new code (for another device of theirs, or if they lost it)" aria-label={`New code for ${g.name}`}
                onClick={async () => { const j = await post({ newCode: g.id }); if (j?.code) setMade({ name: g.name, link: location.origin + g.link, code: j.code, until: g.expires }); }}><Icon name="link" size={15} /></button>
              <button className="icon-btn" title={`Remove ${g.name}: out at once, even from a call`} aria-label={`Remove ${g.name}`} onClick={() => setSure(g.id)}><Icon name="x" size={15} /></button>
            </span>}
        </div>
      ))}
      {ended.map((g) => (
        <div key={g.id} className="guest-row ended"><Avatar name={g.name} size={26} />
          <span className="who">{g.name}<small>{g.revoked ? `removed ${day(g.revoked)}` : `ended ${day(g.expires!)}`} · their messages stay</small></span></div>
      ))}
      {err && <p className="error" role="status">{err}</p>}
    </div>
  );
}
