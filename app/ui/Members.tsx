"use client";
// A private channel's people: who's in it, adding and removing (the owner, or members if allowed), the invite
// link for friends who aren't here yet, handing it over, and leaving.
import { useCallback, useEffect, useState } from "react";
import type { Channel } from "@/lib/db";
import { errText } from "./errText";
import { HouseRules, PeoplePicker } from "./ChannelDialog";
import { Avatar, Icon } from "./icons";
import { Guests } from "./Guests";

type People = { people: { name: string; owner: boolean; added: number; by: string | null }[]; invite: string | null; inviteUntil: number | null;
  membersAdd: boolean; manage: boolean; add: boolean; guests: { name: string; until: number | null }[] };

export function Members({ channel, me, onClose, onLeft }: { channel: Channel; me: string; onClose: () => void; onLeft: () => void }) {
  const [p, setP] = useState<People | null>(null);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState<string[]>([]);
  const [sure, setSure] = useState<string | null>(null);   // "remove:<name>", "hand:<name>" or "leave", asked inline
  const [copied, setCopied] = useState(false);
  const url = `/api/channels/${channel.id}/people`;
  const load = useCallback(async () => {
    const r = await fetch(url);
    if (r.ok) setP(await r.json()); else setErr(await errText(r));
  }, [url]);
  useEffect(() => { void load(); }, [load, channel.members]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);

  const act = async (body: object) => {
    setErr(""); setSure(null);
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { setErr(await errText(r)); return false; }
    await load(); return true;
  };
  const addAll = async () => { for (const n of adding) if (!(await act({ add: n }))) return; setAdding([]); };
  const link = p?.invite ? location.origin + p.invite : "";
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setErr("Copy didn't work: select the link and copy it."); } };
  const isOwner = p?.people.find((x) => x.owner)?.name === me;

  return (
    <>
      <div className="sheet-scrim dim" onClick={onClose} />
      <div className="dialog members" role="dialog" aria-label={`People in ${channel.name}`}>
        <header><b><Icon name="lock" size={16} /> {channel.name}</b><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button></header>
        <p className="sub">Private · {p ? p.people.length : "…"} {p?.people.length === 1 ? "person" : "people"}</p>
        <ul className="member-list">
          {p?.people.map((x) => (
            <li key={x.name}>
              <Avatar name={x.name} size={32} />
              <span className="who">{x.name}{x.name === me ? " (you)" : ""}{!x.owner && x.by && <small>added by {x.by}</small>}</span>
              {x.owner ? <span className="role owner">Owner</span>
                : sure === "remove:" + x.name ? <span className="confirm-inline">Remove?
                    <button className="btn danger" onClick={() => void act({ remove: x.name })}>Remove</button>
                    <button className="link" onClick={() => setSure(null)}>Keep</button></span>
                : sure === "hand:" + x.name ? <span className="confirm-inline">Make owner?
                    <button className="btn primary" onClick={() => void act({ handOver: x.name })}>Yes</button>
                    <button className="link" onClick={() => setSure(null)}>No</button></span>
                : p.manage && x.name !== me && <span className="member-tools">
                    {isOwner && <button className="icon-btn" title={`Hand ${channel.name} to ${x.name}`} aria-label={`Make ${x.name} the owner`} onClick={() => setSure("hand:" + x.name)}><Icon name="star" size={15} /></button>}
                    <button className="icon-btn" title={`Remove ${x.name}`} aria-label={`Remove ${x.name}`} onClick={() => setSure("remove:" + x.name)}><Icon name="x" size={15} /></button>
                  </span>}
            </li>
          ))}
        </ul>

        {p?.add && <div className="member-add">
          <PeoplePicker chosen={adding} onChange={setAdding} exclude={p.people.map((x) => x.name)} />
          {adding.length > 0 && <button className="btn primary" onClick={() => void addAll()}>Add {adding.length === 1 ? adding[0] : `${adding.length} people`}</button>}
        </div>}

        {p?.manage ? <Guests channel={channel} onChange={() => void load()} />
          : p && p.guests.length > 0 && <div className="guest-list readonly">
            <span className="dev-title">Guests</span>
            {p.guests.map((g) => <div key={g.name} className="guest-row"><Avatar name={g.name} size={26} /><span className="who">{g.name}<small>{g.until ? `guest until ${new Date(g.until).toLocaleDateString([], { day: "numeric", month: "short" })}` : "guest"}</small></span></div>)}
          </div>}

        {p?.manage && <>
          <div className="invite-link">
            <Icon name="link" size={16} />
            {p.invite ? <>
              <code title={link}>{link.replace(/^https?:\/\//, "")}</code>
              <button className="btn" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button>
              <button className="icon-btn" title="Stop this link" aria-label="Stop the invite link" onClick={() => void act({ invite: "off" })}><Icon name="x" size={15} /></button>
            </> : <>
              <span className="grow">Invite link for friends who aren&apos;t here yet</span>
              <button className="btn" onClick={() => void act({ invite: "new" })}>Make one</button>
            </>}
          </div>
          {p.invite && p.inviteUntil && <p className="hint">Works until {new Date(p.inviteUntil).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}. They still need the site password, then an account.</p>}
          <label className="check"><input type="checkbox" checked={p.membersAdd} onChange={(e) => void act({ membersAdd: e.target.checked })} /><span>Members can add people too</span></label>
        </>}

        <p className="watch-note"><Icon name="eye" size={14} /> The site owner can look in to keep things within the house rules.</p>
        <HouseRules />
        {err && <p className="error" role="status">{err}</p>}
        {p && !isOwner && p.people.some((x) => x.name === me) && <footer>
          {sure === "leave" ? <span className="confirm-inline">Leave {channel.name}? You&apos;d need to be added again.
              <button className="btn danger" onClick={async () => { if (await act({ leave: true })) onLeft(); }}>Leave</button>
              <button className="link" onClick={() => setSure(null)}>Stay</button></span>
            : <button className="btn danger-text" onClick={() => setSure("leave")}><Icon name="leave" size={16} /> Leave this channel</button>}
        </footer>}
      </div>
    </>
  );
}
