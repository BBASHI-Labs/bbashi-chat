"use client";
// The site owner's page: reports first, then everyone with an account (block someone), then every channel (private ones
// too) with who runs it, how many people and how busy it is. Look in (reads along, members can see you), delete a channel, remove a reported message.
import { useCallback, useEffect, useState } from "react";
import { errText } from "./errText";
import { Avatar, Icon } from "./icons";

type Data = {
  channels: { id: number; name: string; kind: "public" | "private"; house: boolean; owner: string | null; people: number | null; messages: number; last: number | null }[];
  reports: { id: number; channel: number; channelName: string | null; by: string; reason: string | null; at: number; done: number | null;
    message: { id: number; author: string; text: string | null; file: string | null } | null }[];
  people: { id: number; name: string; lastOn: number | null; blocked: boolean; owner: boolean }[];
};
const when = (t: number | null) => {
  if (!t) return "never";
  const d = (Date.now() - t) / 86400_000;
  return d < 1 ? "today" : d < 2 ? "yesterday" : d < 30 ? `${Math.floor(d)} days ago` : new Date(t).toLocaleDateString([], { day: "numeric", month: "short" });
};

export function OwnerPage({ onClose, onOpen, tick }: { onClose: () => void; onOpen: (channel: number, message?: number) => void; tick: number }) {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [sure, setSure] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await fetch("/api/admin"); if (r.ok) setD(await r.json()); else setErr(await errText(r)); }, []);
  useEffect(() => { void load(); }, [load, tick]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  const call = async (url: string, method: string, body?: object) => {
    setErr(""); setSure(null);
    const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) setErr(await errText(r));
    await load();
  };
  const [q, setQ] = useState("");
  const people = (d?.people ?? []).filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const open = d?.reports.filter((r) => !r.done) ?? [];
  const old = d?.reports.filter((r) => r.done).slice(0, 10) ?? [];

  return (
    <>
      <div className="sheet-scrim dim" onClick={onClose} />
      <div className="dialog owner-page" role="dialog" aria-label="Site owner">
        <header><b><Icon name="shield" size={16} /> Site owner</b><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button></header>

        <h3>Reports {open.length > 0 && <span className="badge">{open.length}</span>}</h3>
        {d && !open.length && <p className="hint">Nothing reported. People can report any message (its ⋯ or a long press).</p>}
        <ul className="reports">
          {open.map((r) => (
            <li key={r.id}>
              <div className="rep-msg">
                {r.message?.text != null || r.message?.file ? <><b>{r.message!.author}</b> {r.message!.text}{r.message!.file && <em> [{r.message!.file}]</em>}</> : <em>Message already deleted</em>}
              </div>
              <small>in {r.channelName ? `#${r.channelName}` : "a deleted channel"} · reported by {r.by} {when(r.at)}{r.reason ? <>: “{r.reason}”</> : ""}</small>
              <div className="rep-actions">
                {r.channelName && <button className="btn" onClick={() => onOpen(r.channel, r.message?.id)}><Icon name="eye" size={14} /> Look</button>}
                {r.message?.text != null && (sure === "msg:" + r.id
                  ? <span className="confirm-inline">Delete it? <button className="btn danger" onClick={() => void call(`/api/channels/${r.channel}/messages/${r.message!.id}`, "DELETE").then(() => call("/api/admin", "POST", { report: r.id }))}>Delete</button>
                      <button className="link" onClick={() => setSure(null)}>Keep</button></span>
                  : <button className="btn danger-text" onClick={() => setSure("msg:" + r.id)}><Icon name="trash" size={14} /> Delete message</button>)}
                <button className="btn" onClick={() => void call("/api/admin", "POST", { report: r.id })}><Icon name="check" size={14} /> Done</button>
              </div>
            </li>
          ))}
        </ul>
        {old.length > 0 && <details className="old-reports"><summary>Dealt with ({old.length})</summary>
          <ul>{old.map((r) => <li key={r.id}><small>{r.message?.author ?? "?"} in #{r.channelName ?? "?"}, reported by {r.by} {when(r.at)}</small></li>)}</ul></details>}

        <h3>People</h3>
        {(d?.people.length ?? 0) > 8 && <input className="op-find" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find someone" aria-label="Find someone" />}
        <div className="owner-channels op-people">
          {people.map((p) => (
            <div key={p.id} className={"oc" + (p.blocked ? " off" : "")}>
              <Avatar name={p.name} size={28} />
              <span className="oc-name">{p.name}<small>{p.owner ? "You, the site owner" : p.blocked ? "Blocked" : p.lastOn ? `Here ${when(p.lastOn)}` : "Never came back"}</small></span>
              {p.owner ? null : p.blocked ? <button className="btn" onClick={() => void call("/api/admin", "POST", { unblock: p.id })}>Unblock</button>
                : sure === "block:" + p.id
                  ? <span className="confirm-inline"><button className="btn danger" onClick={() => void call("/api/admin", "POST", { block: p.id })}>Block {p.name}</button><button className="link" onClick={() => setSure(null)}>Keep</button></span>
                  : <button className="btn" aria-label={`Block ${p.name}`} onClick={() => setSure("block:" + p.id)}>Block</button>}
            </div>
          ))}
          {d && !people.length && <p className="hint">Nobody by that name.</p>}
        </div>
        <p className="hint">Blocking puts someone out at once, on every device they&apos;re signed in on. What they wrote stays. If they know the password, change it and make a new invite link too: on another device they could come in as a guest.</p>

        <h3>Channels</h3>
        <div className="owner-channels">
          {d?.channels.map((c) => (
            <div key={c.id} className="oc">
              <Icon name={c.kind === "private" ? "lock" : c.house ? "star" : "globe"} size={15} />
              <span className="oc-name">{c.name}<small>{c.house ? "the site's own" : `${c.kind === "private" ? "Private" : "Community"} · ${c.owner ?? "?"}'s`}{c.people !== null ? ` · ${c.people} ${c.people === 1 ? "person" : "people"}` : ""}</small></span>
              <small className="oc-act">{c.messages} {c.messages === 1 ? "message" : "messages"} · {when(c.last)}</small>
              <button className="icon-btn" title={c.kind === "private" ? "Look in (members see you're there)" : "Open"} aria-label={`Open ${c.name}`} onClick={() => onOpen(c.id)}><Icon name="eye" size={16} /></button>
              {sure === "ch:" + c.id
                ? <span className="confirm-inline"><button className="btn danger" onClick={() => void call(`/api/channels/${c.id}`, "DELETE")}>Delete</button><button className="link" onClick={() => setSure(null)}>Keep</button></span>
                : <button className="icon-btn" title={`Delete #${c.name} for everyone`} aria-label={`Delete ${c.name}`} onClick={() => setSure("ch:" + c.id)}><Icon name="trash" size={16} /></button>}
            </div>
          ))}
        </div>
        <p className="hint">Looking into a private channel shows you there (reading) like anyone else, and you can't write in it.</p>
        {err && <p className="error" role="status">{err}</p>}
      </div>
    </>
  );
}
