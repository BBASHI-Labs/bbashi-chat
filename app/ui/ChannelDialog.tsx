"use client";
// Making a channel, or changing one you run: name, public or private (and who is in it, when making a private one),
// icon, colour and what it allows. The house rules show when making one.
import { errText } from "./errText";
import { useEffect, useState } from "react";
import type { Channel } from "@/lib/db";
import { ALLOW_ALL, COLORS, ICONS, type Allow } from "@/lib/look";
import { Avatar, Icon, type IconName } from "./icons";

/** A channel's icon in its colour: # unless its maker picked one. */
export function ChannelIcon({ c, size = 16 }: { c: Pick<Channel, "icon" | "color">; size?: number }) {
  return c.icon
    ? <span className="ch-icon" style={c.color ? { color: c.color } : undefined}><Icon name={c.icon as IconName} size={size} /></span>
    : <span className="hash" style={c.color ? { color: c.color } : undefined}>#</span>;
}

const SWITCHES: { key: keyof Allow; label: string; icon: IconName }[] = [
  { key: "chat", label: "Chat & files", icon: "chat" },
  { key: "voice", label: "Voice", icon: "mic" },
  { key: "camera", label: "Camera", icon: "cam" },
  { key: "screen", label: "Screen share", icon: "screen" },
];

async function call<T>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  if (!r.ok) throw new Error(await errText(r));
  return r.status === 204 ? (undefined as T) : r.json();
}

export function ChannelDialog({ channel, onClose, onSaved, onDelete, startKind = "public" }: {
  channel?: Channel; onClose: () => void; onSaved: (c: Channel) => void; onDelete?: () => void; startKind?: "public" | "private";
}) {
  const editing = !!channel;
  const [name, setName] = useState(channel?.name ?? "");
  const [icon, setIcon] = useState<string | null>(channel?.icon ?? null);
  const [color, setColor] = useState<string | null>(channel?.color ?? null);
  const [allow, setAllow] = useState<Allow>(channel?.allow ?? ALLOW_ALL);
  const [kind, setKind] = useState<"public" | "private">(channel?.kind ?? startKind);
  const [people, setPeople] = useState<string[]>([]);   // making a private one: who's in it from the start
  const [err, setErr] = useState("");
  const [sure, setSure] = useState(false);   // "Delete for everyone?" asked inline
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);

  const flip = (k: keyof Allow) => setAllow((a) => {
    const next = { ...a, [k]: !a[k] };
    if (!next.voice) { next.camera = false; next.screen = false; }   // camera and screen ride on voice
    if ((k === "camera" || k === "screen") && next[k]) next.voice = true;
    return next;
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!name.trim()) return setErr("Give the channel a name.");
    if (!allow.chat && !allow.voice) return setErr("Leave chat or voice on, or there's nothing to do there.");
    setBusy(true);
    try {
      const look = { name: name.trim(), icon, color, allow, kind };
      let c: Channel;
      if (!channel) { const r = await call<{ id: number }>("/api/channels", "POST", { ...look, people: kind === "private" ? people : [] }); c = { id: r.id } as Channel; }
      else {
        const r = await call<Partial<Channel>>(`/api/channels/${channel.id}`, "PATCH", look);
        c = { ...channel, ...r, kind: channel.house ? channel.kind : kind } as Channel;
      }
      onSaved(c);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };

  return (
    <>
      <div className="sheet-scrim dim" onClick={onClose} />
      <form className="dialog" role="dialog" aria-label={editing ? `Edit #${channel.name}` : "New channel"} onSubmit={save}>
        <header><b>{editing ? "Edit channel" : "New channel"}</b><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button></header>

        <div className="name-row">
          <span className="preview"><ChannelIcon c={{ icon, color }} size={18} /></span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Channel name" aria-label="Channel name" maxLength={40} autoFocus={!editing} />
        </div>

        <div className="field">
          <span>Icon</span>
          <div className="picks">
            {ICONS.map((i) => (
              <button type="button" key={i} className="pick" aria-pressed={(icon ?? "hash") === i} aria-label={i} onClick={() => setIcon(i === "hash" ? null : i)}
                style={color ? { color } : undefined}>
                {i === "hash" ? <b>#</b> : <Icon name={i as IconName} size={18} />}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Colour</span>
          <div className="swatches">
            <button type="button" className="none" aria-pressed={!color} aria-label="No colour" title="No colour" onClick={() => setColor(null)} />
            {COLORS.map((c) => <button type="button" key={c} style={{ background: c }} aria-pressed={color === c} aria-label={c} onClick={() => setColor(c)} />)}
          </div>
        </div>

        <div className="field">
          <span>Allowed here</span>
          <div className="toggles">
            {SWITCHES.map((s) => (
              <button type="button" key={s.key} className="toggle" aria-pressed={allow[s.key]} onClick={() => flip(s.key)}>
                <Icon name={s.icon} size={16} /> {s.label}
              </button>
            ))}
          </div>
        </div>

        {!channel?.house && (
          <div className="kinds" role="radiogroup" aria-label="Who can join">
            <button type="button" role="radio" aria-checked={kind === "public"} className={"kind" + (kind === "public" ? " on" : "")} onClick={() => setKind("public")}>
              <b><Icon name="globe" size={16} /> Public</b><span>Everyone here sees it and can join</span></button>
            <button type="button" role="radio" aria-checked={kind === "private"} className={"kind" + (kind === "private" ? " on" : "")} onClick={() => setKind("private")}>
              <b><Icon name="lock" size={16} /> Private</b><span>Only people you add; hidden from everyone else</span></button>
          </div>
        )}
        {!editing && kind === "private" && <PeoplePicker chosen={people} onChange={setPeople} />}
        {editing && channel.kind === "public" && kind === "private" && <p className="hint">After saving, add people under <Icon name="people" size={13} /> People. Until then only you are in it.</p>}

        {err && <p className="error" role="status">{err}</p>}
        <footer>
          {editing && onDelete && (sure
            ? <span className="confirm-inline">Delete #{channel?.name} for everyone?
                <button type="button" className="btn danger" onClick={onDelete}>Delete</button>
                <button type="button" className="link" onClick={() => setSure(false)}>Keep</button></span>
            : <button type="button" className="btn danger-text" onClick={() => setSure(true)}><Icon name="trash" size={16} /> Delete</button>)}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{editing ? "Save" : "Make it"}</button>
        </footer>
        {!editing && <HouseRules />}
      </form>
    </>
  );
}

/** Pick people (accounts) by typing: chips, and suggestions under the box. */
export function PeoplePicker({ chosen, onChange, exclude = [], label = "Add people" }: { chosen: string[]; onChange: (p: string[]) => void; exclude?: string[]; label?: string }) {
  const [all, setAll] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  useEffect(() => { void fetch("/api/people").then((r) => (r.ok ? r.json() : [])).then(setAll).catch(() => {}); }, []);
  const me = typeof document !== "undefined" ? document.querySelector<HTMLElement>(".me .label")?.textContent ?? "" : "";
  const left = all.filter((n) => n !== me && !chosen.includes(n) && !exclude.includes(n));
  const sugg = q.trim() ? left.filter((n) => n.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6) : [];
  const add = (n: string) => { onChange([...chosen, n]); setQ(""); setHi(0); };
  return (
    <div className="people-pick">
      <div className="pp-box">
        {chosen.map((n) => <span key={n} className="pp-chip"><Avatar name={n} size={18} />{n}
          <button type="button" aria-label={`Remove ${n}`} onClick={() => onChange(chosen.filter((x) => x !== n))}><Icon name="x" size={12} /></button></span>)}
        <input value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }} placeholder={chosen.length ? "" : label + ": type a name"} aria-label={label}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(sugg.length - 1, h + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
            else if (e.key === "Enter" && sugg[hi]) { e.preventDefault(); add(sugg[hi]); }
            else if (e.key === "Backspace" && !q && chosen.length) onChange(chosen.slice(0, -1));
          }} />
      </div>
      {sugg.length > 0 && <ul className="pp-sugg" role="listbox">{sugg.map((n, i) => (
        <li key={n} role="option" aria-selected={i === hi} className={i === hi ? "hi" : undefined} onPointerDown={(e) => { e.preventDefault(); add(n); }}><Avatar name={n} size={20} />{n}</li>))}</ul>}
      {q.trim() && !sugg.length && <p className="hint">No account called “{q.trim()}”. Friends without an account: use the invite link afterwards.</p>}
    </div>
  );
}

/** The house rules (lib/pages.ts), folded away under one line. */
export function HouseRules({ open: start = false }: { open?: boolean }) {
  const [rules, setRules] = useState<string[]>([]);
  useEffect(() => { void fetch("/api/rules").then((r) => (r.ok ? r.json() : [])).then(setRules).catch(() => {}); }, []);
  if (!rules.length) return null;
  return (
    <details className="house-rules" open={start}>
      <summary><Icon name="shield" size={14} /> Making a channel means keeping to the house rules</summary>
      <ul>{rules.map((x) => <li key={x}>{x}</li>)}</ul>
    </details>
  );
}
