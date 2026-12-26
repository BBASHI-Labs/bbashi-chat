"use client";
// Someone's card: a click on any name in the sidebar. At the top, their rank and a few numbers (accounts
// only: guests have none); below, for people in your call, how loud you hear them, or mute them just for you.
import { useEffect, useRef, useState } from "react";
import { Avatar, Icon } from "./icons";
import { Badge, hours } from "./rank";
import type { PersonVolume } from "./voice";

type Profile = { guest: true } | { guest?: false; name: string; voiceS: number; longestS: number; messages: number; days: number;
  since: number; rank: number; rankName: string; next: string | null; progress: number };

export function PersonMenu({ name, at, volume, onClose }: {
  name: string; at: DOMRect; onClose: () => void;
  volume?: { vol: PersonVolume; sharing: boolean; onChange: (v: PersonVolume) => void };
}) {
  const box = useRef<HTMLDivElement>(null);
  const [p, setP] = useState<Profile | null>(null);
  useEffect(() => {
    let live = true;
    setP(null);
    fetch(`/api/profile?name=${encodeURIComponent(name)}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (live) setP(j); }).catch(() => {});
    return () => { live = false; };
  }, [name]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const out = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node) && !(e.target as Element).closest?.(".voice-people li.has-menu")) onClose(); };
    addEventListener("keydown", k); addEventListener("pointerdown", out);
    return () => { removeEventListener("keydown", k); removeEventListener("pointerdown", out); };
  }, [onClose]);
  // Beside the name; on a narrow screen (phone drawer), just below it.
  const height = (p && !p.guest ? 230 : 60) + (volume ? 120 : 0);
  const wide = innerWidth - at.right > 280;
  const style = wide ? { left: at.right + 6, top: Math.max(8, Math.min(at.top - 10, innerHeight - height - 16)) }
    : { left: Math.max(8, Math.min(at.left, innerWidth - 268)), top: Math.min(at.bottom + 4, innerHeight - height - 16) };
  const vol = volume?.vol, pct = vol ? Math.round(vol.v * 100) : 100;
  return (
    <div ref={box} className="person-menu" style={style} role="dialog" aria-label={name}>
      <header><Avatar name={name} size={32} /><div><b>{name}</b>
        {p && !p.guest && <div className="card-rank"><Badge rank={p.rank} big />{p.rankName}</div>}
        {p?.guest && <div className="guest">Guest</div>}
      </div></header>
      {p && !p.guest && <>
        {p.next && <><div className="prog"><span style={{ width: `${Math.round(p.progress * 100)}%` }} /></div>
          <div className="next">{Math.round(p.progress * 100)}% of the way to <b>{p.next}</b></div></>}
        <div className="stats">
          <div className="stat"><b>{hours(p.voiceS)}</b><small>in voice</small></div>
          <div className="stat"><b>{p.messages.toLocaleString()}</b><small>messages</small></div>
          <div className="stat"><b>{p.days}</b><small>{p.days === 1 ? "day" : "days"} dropped in</small></div>
          <div className="stat"><b>{hours(p.longestS)}</b><small>longest call</small></div>
        </div>
        <div className="since">Here since {new Date(p.since).toLocaleDateString(undefined, { month: "short", year: "numeric" })}</div>
      </>}
      {volume && vol && <>
        {p && <hr />}
        <label className="vol">
          <span>Volume <b>{vol.m ? "muted" : `${pct}%`}</b></span>
          <input type="range" min={0} max={200} step={5} list="vol-marks" value={pct} aria-label={`Volume for ${name}`}
            onChange={(e) => volume.onChange({ ...vol, v: Number(e.target.value) / 100, m: false })} />
        </label>
        {volume.sharing && (
          <label className="vol">
            <span>Screen sound <b>{vol.m ? "muted" : `${Math.round((vol.s ?? 1) * 100)}%`}</b></span>
            <input type="range" min={0} max={200} step={5} list="vol-marks" value={Math.round((vol.s ?? 1) * 100)} aria-label={`Screen sound for ${name}`}
              onChange={(e) => volume.onChange({ ...vol, s: Number(e.target.value) / 100, m: false })} />
          </label>
        )}
        <datalist id="vol-marks"><option value={100} /></datalist>
        <div className="row">
          <button className={"btn" + (vol.m ? " danger" : "")} onClick={() => volume.onChange({ ...vol, m: !vol.m })}>
            <Icon name={vol.m ? "headOff" : "head"} size={15} /> {vol.m ? "Unmute for me" : "Mute for me"}
          </button>
          {(pct !== 100 || vol.m || (vol.s ?? 1) !== 1) && <button className="link" onClick={() => volume.onChange({ v: 1, m: false })}>Reset</button>}
        </div>
      </>}
    </div>
  );
}
