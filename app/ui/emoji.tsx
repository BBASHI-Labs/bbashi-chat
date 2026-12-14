"use client";
// Emoji on the page: Google's animated Noto emoji for normal ones (our copy under /emoji/, still pictures
// with Data saver or "reduce motion"), our own :name: emoji and stickers, and the picker for both.
import { errText } from "./errText";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { EMOJI_NAME, charsOf, codeOf } from "@/lib/emoji";
import { Icon } from "./icons";

export type Own = { name: string; kind: "emoji" | "sticker"; by: string; v: number };
type Noto = { c: string; t: string[]; g: string };

// --- stores: our own emoji (from /api/emoji, again on SSE "emoji") and the Noto index (once) ---
let own: Own[] = [], ownMap = new Map<string, Own>();
let noto: Noto[] = [], notoCode = new Map<string, string>();   // code without fe0f -> file code
let still = false;
const subs = new Set<() => void>();
const ping = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
let tick = 0;
const bump = () => { tick++; ping(); };

export async function loadOwnEmoji() {
  const r = await fetch("/api/emoji").catch(() => null);
  if (!r?.ok) return;
  own = await r.json(); ownMap = new Map(own.map((e) => [e.name, e])); bump();
}
let notoLoading = false, notoWait = 5000;
/** The emoji list; tried again a few seconds later if it didn't come (e.g. during an update), less and less often (a site without the emoji pack). */
export function loadNoto() {
  if (notoLoading || noto.length) return; notoLoading = true;
  void fetch(`/emoji/index.json?p=${PACK}`).then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then((list: Noto[]) => {
    noto = list; notoCode = new Map(list.map((n) => [n.c.split("_").filter((x) => x !== "fe0f").join("_"), n.c])); bump();
  }).catch(() => { setTimeout(loadNoto, notoWait); notoWait = Math.min(notoWait * 2, 600_000); }).finally(() => { notoLoading = false; });
}
/** Still pictures instead of moving ones (Data saver, or the system asks for less motion). */
export function setStillEmoji(on: boolean) { if (still !== on) { still = on; bump(); } }
const useTick = () => useSyncExternalStore(subscribe, () => tick, () => 0);

export const ownUrl = (e: Own) => `/api/emoji?name=${e.name}&v=${e.v}`;
const PACK = 2;   // bump when scripts/emoji-pack.sh output changes (new address = fresh copies everywhere)
const notoUrl = (code: string, calm = false) => `/emoji/${still || calm ? "s" : "a"}/${code}.webp?p=${PACK}`;

/** One emoji, drawn: 😂 (animated if we have it) or :name: (ours). Unknown ones stay as text. */
export function Emo({ e, size = 22, calm = false }: { e: string; size?: number; calm?: boolean }) {
  useTick();
  if (e.startsWith(":")) {
    const o = ownMap.get(e.slice(1, -1));
    if (!o) return <>{e}</>;
    const s = o.kind === "sticker" ? Math.max(size, 140) : size;
    return <img className={"emo" + (o.kind === "sticker" ? " sticker" : "")} src={ownUrl(o)} width={s} height={s} alt={e} title={e} draggable={false} />;
  }
  const code = notoCode.get(codeOf(e));
  if (!code) return <span className="emo-text" style={{ fontSize: size * 0.9 }}>{e}</span>;
  return <img className="emo" src={notoUrl(code, calm)} width={size} height={size} alt={e} draggable={false} loading="lazy" />;
}

// --- the picker ---
const GROUPS: [string, string][] = [["Smileys and emotions", "smile"], ["People", "hand"], ["Animals and nature", "paw"], ["Food and drink", "food"],
  ["Travel and places", "car"], ["Activities and events", "ball"], ["Objects", "bulb"], ["Symbols", "heart"], ["Flags", "flag"]];
const RECENT = "lvc:emojiRecent";
const recent = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT) || "[]"); } catch { return []; } };
const remember = (e: string) => { try { localStorage.setItem(RECENT, JSON.stringify([e, ...recent().filter((x) => x !== e)].slice(0, 16))); } catch {} };

/** Emoji / Ours. Picking a normal emoji gives its characters; ours give ":name:" (and `sticker` true for stickers). */
export function EmojiPicker({ me, onPick, onClose, stickers = true }: { me: string; onPick: (e: string, sticker: boolean) => void; onClose: () => void; stickers?: boolean }) {
  useTick();
  const [tab, setTab] = useState<"emoji" | "ours">("emoji");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { loadNoto(); }, []);
  useEffect(() => {
    const out = (ev: PointerEvent) => { if (!box.current?.contains(ev.target as Node)) onClose(); };
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.stopPropagation(); onClose(); } };
    const t = setTimeout(() => addEventListener("pointerdown", out));   // not the click that opened it
    addEventListener("keydown", key, true);
    return () => { clearTimeout(t); removeEventListener("pointerdown", out); removeEventListener("keydown", key, true); };
  }, [onClose]);

  const pick = (e: string, sticker = false) => { remember(e); onPick(e, sticker); };
  const s = q.trim().toLowerCase().replace(/^:|:$/g, "");
  const found = useMemo(() => (s ? noto.filter((n) => n.t.some((t) => t.includes(s))).slice(0, 80) : []), [s, tick]);   // eslint-disable-line react-hooks/exhaustive-deps
  const ours = own.filter((o) => (stickers || o.kind === "emoji") && (!s || o.name.includes(s)));
  const rec = recent().filter((e) => !e.startsWith(":") || ownMap.has(e.slice(1, -1)));

  // in the picker emoji stand still (2 KB each instead of ~35) and move under the pointer
  const [hot, setHot] = useState<string | null>(null);
  const cell = (e: string, key: string, title: string) => <button key={key} type="button" title={title} onClick={() => pick(e)}
    onPointerEnter={() => setHot(key)} onPointerLeave={() => setHot((h) => (h === key ? null : h))}><Emo e={e} size={28} calm={hot !== key} /></button>;
  return (
    <div className="emoji-picker" ref={box} role="dialog" aria-label="Emoji">
      <div className="ep-top">
        <div className="ep-tabs" role="tablist">
          <button role="tab" aria-selected={tab === "emoji"} onClick={() => { setTab("emoji"); setQ(""); }}>Emoji</button>
          <button role="tab" aria-selected={tab === "ours"} onClick={() => { setTab("ours"); setQ(""); }}>Ours{own.length ? ` · ${own.length}` : ""}</button>
        </div>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search emoji" />
      </div>
      <div className="ep-body">
        {tab === "emoji" ? (s ? <div className="ep-grid">{found.map((n) => cell(charsOf(n.c), n.c, `:${n.t[0] ?? ""}:`))}{!found.length && <p className="ep-none">Nothing called “{q}”.</p>}</div> : <>
          {rec.length > 0 && <><h4>Recent</h4><div className="ep-grid">{rec.map((e) => e.startsWith(":") ? <button key={e} type="button" title={e} onClick={() => pick(e, ownMap.get(e.slice(1, -1))?.kind === "sticker")}><Emo e={e} size={28} /></button> : cell(e, e, e))}</div></>}
          {GROUPS.map(([g]) => { const list = noto.filter((n) => n.g === g); return list.length ? <div key={g}><h4>{g.replace(" and ", " & ")}</h4><div className="ep-grid">{list.map((n) => cell(charsOf(n.c), n.c, `:${n.t[0] ?? ""}:`))}</div></div> : null; })}
          {!noto.length && <p className="ep-none">Loading…</p>}
        </>) : <>
          {adding ? <AddOwn onDone={() => setAdding(false)} /> : <button type="button" className="ep-add" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Add an emoji or sticker</button>}
          {ours.filter((o) => o.kind === "emoji").length > 0 && <><h4>Emoji</h4><div className="ep-grid">{ours.filter((o) => o.kind === "emoji").map((o) => <OwnCell key={o.name} o={o} me={me} onPick={() => pick(`:${o.name}:`)} />)}</div></>}
          {stickers && ours.some((o) => o.kind === "sticker") && <><h4>Stickers</h4><div className="ep-grid stickers">{ours.filter((o) => o.kind === "sticker").map((o) => <OwnCell key={o.name} o={o} me={me} onPick={() => pick(`:${o.name}:`, true)} />)}</div></>}
          {!own.length && !adding && <p className="ep-none">Nothing yet: add inside jokes, faces, game moments. Everyone here can use them.</p>}
        </>}
      </div>
    </div>
  );
}

function OwnCell({ o, me, onPick }: { o: Own; me: string; onPick: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <span className="ep-own">
      <button type="button" title={`:${o.name}: · added by ${o.by}`} onClick={onPick}><img src={ownUrl(o)} alt={`:${o.name}:`} width={o.kind === "sticker" ? 64 : 28} height={o.kind === "sticker" ? 64 : 28} /></button>
      {o.by === me && (sure
        ? <button type="button" className="ep-del sure" title="Yes, remove it" aria-label={`Yes, remove :${o.name}:`} onClick={() => void fetch(`/api/emoji?name=${o.name}`, { method: "DELETE" }).then(loadOwnEmoji)}><Icon name="check" size={12} /></button>
        : <button type="button" className="ep-del" title="Remove" aria-label={`Remove :${o.name}:`} onClick={() => setSure(true)}><Icon name="x" size={12} /></button>)}
    </span>
  );
}

/** Pick a picture (or short GIF), name it, emoji or sticker. Still pictures are shrunk here; GIFs/WebPs go as they are (under 512 KB). */
function AddOwn({ onDone }: { onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"emoji" | "sticker">("emoji");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const choose = (f: File | undefined) => {
    if (!f) return;
    setFile(f); setUrl(URL.createObjectURL(f)); setErr(null);
    if (!name) setName(f.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24));
  };
  const save = async () => {
    if (!file) return;
    const n = name.toLowerCase();
    if (!EMOJI_NAME.test(n)) { setErr("Name: 2–24 letters, numbers or _."); return; }
    setBusy(true); setErr(null);
    try {
      const body = /gif|webp/.test(file.type) ? file : await shrink(file, kind === "sticker" ? 320 : 128);
      if (body.size > 512 * 1024) throw new Error("Too big: keep it under 512 KB.");
      const r = await fetch(`/api/emoji?name=${n}&kind=${kind}`, { method: "POST", headers: { "content-type": body.type }, body });
      if (!r.ok) throw new Error(await errText(r));
      await loadOwnEmoji(); onDone();
    } catch (e) { setErr((e as Error).message || "Couldn't add it."); } finally { setBusy(false); }
  };
  return (
    <div className="ep-form">
      <button type="button" className="ep-pic" onClick={() => input.current?.click()} aria-label="Choose a picture">
        {url ? <img src={url} alt="" /> : <Icon name="plus" size={20} />}
      </button>
      <input ref={input} type="file" accept="image/png,image/webp,image/gif,image/jpeg" hidden onChange={(e) => choose(e.target.files?.[0])} />
      <div className="ep-fields">
        <label className="ep-name"><span>:</span><input value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} placeholder="name" aria-label="Name" maxLength={24} /><span>:</span></label>
        <div className="chips">
          <button type="button" className={kind === "emoji" ? "on" : ""} onClick={() => setKind("emoji")}>Emoji</button>
          <button type="button" className={kind === "sticker" ? "on" : ""} onClick={() => setKind("sticker")}>Sticker</button>
        </div>
        {err && <small className="ep-err">{err}</small>}
      </div>
      <div className="ep-actions">
        <button type="button" className="btn primary" disabled={!file || busy} onClick={() => void save()}>{busy ? "Adding…" : "Add"}</button>
        <button type="button" className="icon-btn" onClick={onDone} aria-label="Cancel"><Icon name="x" size={16} /></button>
      </div>
    </div>
  );
}

async function shrink(file: File, max: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't read that picture."))), "image/webp", 0.85));
}
