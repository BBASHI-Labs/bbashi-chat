"use client";
// Your picture: an animal, a face you put together, your initials, or a photo. Opens from the picture in your profile.
import { useEffect, useRef, useState } from "react";
import { ANIMAL_NAMES, BACKS, EXTRAS, HAIR, SKIN, STYLES, draw, readCode, writeCode, type Look } from "@/lib/faces";
import { avatarKind, loadAvatars, squareJpeg } from "./avatars";
import { errText } from "./errText";
import { Icon } from "./icons";

const KINDS = [["animal", "Animal"], ["face", "Face"], ["init", "Initials"]] as const;
const any = (n: number) => Math.floor(Math.random() * n);

export function PictureDialog({ me, onClose }: { me: string; onClose: () => void }) {
  const [was] = useState(() => avatarKind(me));
  const [l, setL] = useState<Look>(() => ({ ...(readCode(was) ?? readCode("animal:fox:1")!), auto: false }));
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    addEventListener("keydown", k, true);
    box.current?.querySelector<HTMLElement>(".seg [aria-pressed=true]")?.focus();
    return () => removeEventListener("keydown", k, true);
  }, [onClose]);

  const send = async (init: () => Promise<RequestInit>) => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/avatar", { method: "POST", ...(await init()) });
      if (r.ok) { await loadAvatars(); onClose(); return; }
      setErr(await errText(r));
    } catch (e) { setErr(e instanceof TypeError ? "Couldn't reach the server. Try again." : "Couldn't read that picture."); }
    setBusy(false);
  };
  const photo = (f: File | undefined) => { if (f) void send(async () => ({ headers: { "content-type": "image/jpeg" }, body: await squareJpeg(f) })); };
  const save = () => void send(async () => ({ headers: { "content-type": "application/json" }, body: JSON.stringify({ pick: writeCode(l) }) }));

  const pic = (x: Look, size: number) => <img src={draw(x, me)} alt="" width={size} height={size} draggable={false} />;
  const row = (label: string, names: string[], on: number, set: (i: number) => void, show: (i: number) => React.ReactNode) => (
    <div className="pd-row" role="group" aria-label={label}><small>{label}</small>
      <div>{names.map((n, i) => <button type="button" key={n} title={n} aria-label={n} aria-pressed={on === i} onClick={() => set(i)}>{show(i)}</button>)}</div></div>);
  const dots = (label: string, all: string[], on: number, set: (i: number) => void) =>
    row(label, all.map((_, i) => `${label} ${i + 1}`), on, set, (i) => <i className="pd-dot" style={{ background: all[i] }} />);
  const face = (v: Partial<Look["face"]>) => ({ ...l, face: { ...l.face, ...v } });

  return (
    <>
      <div className="sheet-scrim dim over" onClick={onClose} />
      <div className="dialog pic-dialog" role="dialog" aria-label="Your picture" ref={box}>
        <header><b>Your picture</b><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button></header>
        <div className="pd-top">{pic(l, 92)}
          <div><button type="button" className="btn" onClick={() => setL({ ...l, animal: ANIMAL_NAMES[any(ANIMAL_NAMES.length)], back: any(BACKS.length), face: { s: any(SKIN.length), h: any(HAIR.length), t: any(STYLES.length), x: any(EXTRAS.length) } })}>Surprise me</button>
            <button type="button" className="btn" disabled={busy} onClick={() => file.current?.click()}>Use a photo</button></div></div>
        <div className="seg" role="group" aria-label="Kind of picture">{KINDS.map(([k, t]) => <button type="button" key={k} aria-pressed={l.kind === k} onClick={() => setL({ ...l, kind: k })}>{t}</button>)}</div>
        {l.kind === "animal" && row("Animal", ANIMAL_NAMES.map((a) => a[0].toUpperCase() + a.slice(1)), ANIMAL_NAMES.indexOf(l.animal), (i) => setL({ ...l, animal: ANIMAL_NAMES[i] }), (i) => pic({ ...l, animal: ANIMAL_NAMES[i] }, 48))}
        {l.kind === "face" && <>
          {row("Hair", STYLES, l.face.t, (t) => setL(face({ t })), (t) => pic(face({ t }), 48))}
          {dots("Skin", SKIN, l.face.s, (s) => setL(face({ s })))}
          {dots("Hair colour", HAIR, l.face.h, (h) => setL(face({ h })))}
          {row("Extras", EXTRAS, l.face.x, (x) => setL(face({ x })), (x) => pic(face({ x }), 48))}
        </>}
        {dots("Background", BACKS, l.back, (back) => setL({ ...l, back }))}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="ask-btns"><button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" disabled={busy || writeCode(l) === was} onClick={save}>{busy ? "Saving…" : "Use this one"}</button></div>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { photo(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
    </>
  );
}
