"use client";
// Settings > This chat (the site owner only): the chat's own name, logo, colour and welcome line, with the way in as people
// will see it. Saving goes to /api/look, which tells every open page. Pictures are drawn small here, so the server only
// keeps plain PNG/WebP; an SVG never leaves this computer.
import { useEffect, useRef, useState } from "react";
import { WELCOME, PROJECT, logoUrl, site, type Site } from "@/lib/site";
import { errText } from "./errText";
import { ACCENTS, siteAccent } from "./theme";
import { redrawAvatars } from "./avatars";
import { draw, readCode } from "@/lib/faces";

type Logo = { logo: string; icon: string; ink: boolean };

/** Puts a changed look on this page: called when the server says so (App) and after saving. */
export function applySite(s: Site) {
  (window as unknown as { __site: Site }).__site = s;
  const d = document.documentElement;
  if (s.logo) { d.dataset.logo = s.ink ? "ink" : "pic"; d.style.setProperty("--site-logo", `url(${logoUrl(s.logo)})`); }
  else { delete d.dataset.logo; d.style.removeProperty("--site-logo"); }
  siteAccent();
  redrawAvatars();
}

/** A picked picture as a logo (512 px at most) and as a square icon with a little room around it. */
async function drawLogo(file: File): Promise<Logo> {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode();
    const w0 = img.naturalWidth || 512, h0 = img.naturalHeight || 512, k = 512 / Math.max(w0, h0);   // an SVG without a size gets one
    const w = Math.max(1, Math.round(w0 * (file.type === "image/svg+xml" ? k : Math.min(1, k)))), h = Math.max(1, Math.round(h0 * (file.type === "image/svg+xml" ? k : Math.min(1, k))));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(img, 0, 0, w, h);
    const px = x.getImageData(0, 0, w, h).data;
    let solid = 0, light = 0, lo = 255, hi = 0, colour = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 200) continue;
      const r = px[i], g = px[i + 1], b = px[i + 2], l = .3 * r + .59 * g + .11 * b;
      solid++; light += l; lo = Math.min(lo, l); hi = Math.max(hi, l); colour = Math.max(colour, Math.max(r, g, b) - Math.min(r, g, b));
    }
    if (!solid) throw new Error("empty");
    light /= solid;
    const full = solid / (w * h) > .97;                         // a photo or a finished tile, no see-through parts
    const ink = !full && colour < 24 && hi - lo < 60;           // one grey, black or white shape
    const t = document.createElement("canvas"); t.width = t.height = 512;
    const y = t.getContext("2d")!;
    y.fillStyle = light > 150 && !full ? "#17181a" : "#ffffff"; y.fillRect(0, 0, 512, 512);
    const f = full ? Math.max(512 / w, 512 / h) : Math.min(340 / w, 340 / h);
    y.drawImage(c, (512 - w * f) / 2, (512 - h * f) / 2, w * f, h * f);
    // photos as WebP (Safari can't make one: it answers with a PNG, which is fine too)
    const out = (cv: HTMLCanvasElement) => (full ? cv.toDataURL("image/webp", .86) : cv.toDataURL("image/png"));
    return { logo: out(c), icon: out(t), ink };
  } finally { URL.revokeObjectURL(url); }
}

export function SiteLook() {
  const [s, setS] = useState<Site>(site);
  const [name, setName] = useState(s.name), [welcome, setWelcome] = useState(s.welcome), [accent, setAccent] = useState(s.accent || "plain"), [people, setPeople] = useState(s.people);
  const [logo, setLogo] = useState<Logo | null | undefined>(undefined);   // undefined = unchanged, null = the standard one
  const [state, setState] = useState<"" | "saving" | "saved">(""), [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const changed = name.trim() !== s.name || welcome.trim() !== s.welcome || accent !== (s.accent || "plain") || people !== s.people || logo !== undefined;
  useEffect(() => { if (changed) setState(""); }, [changed]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    try { setLogo(await drawLogo(f)); } catch { setErr("That picture can't be read. Try a PNG, SVG, JPG or WebP."); }
  };
  const save = async () => {
    setState("saving"); setErr("");
    const r = await fetch("/api/look", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, welcome, people, accent: accent === "plain" ? "" : accent, ...(logo === undefined ? {} : { logo }) }) }).catch(() => null);
    if (!r?.ok) { setState(""); setErr(r ? await errText(r) : "Couldn't reach the server. Try again."); return; }
    const n: Site = await r.json();
    applySite(n); setS(n); setName(n.name); setWelcome(n.welcome); setAccent(n.accent || "plain"); setPeople(n.people); setLogo(undefined); setState("saved");
  };

  // the logo as it will look: the picked one, the standard mark, or what's there now
  const src = logo ? logo.logo : logo === null ? "/bbashi-chat-mark.svg" : s.logo ? logoUrl(s.logo) : "/bbashi-chat-mark.svg";
  const ink = logo ? logo.ink : logo === null || !s.logo || s.ink;
  const mark = <span className={`own-logo${ink ? " ink" : ""}`} style={{ "--pic": `url("${src}")` } as React.CSSProperties} role="img" aria-label="Logo" />;

  return (
    <form className="site-look" onSubmit={(e) => { e.preventDefault(); if (changed) void save(); }}>
      <div className="door-preview" data-accent={accent === "plain" ? undefined : accent} aria-label="What people see on the way in">
        {mark}<b>{name.trim() || PROJECT.name}</b><span>{welcome.trim() || WELCOME}</span><i>Continue</i>
      </div>
      <label>Name<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={PROJECT.name} /></label>
      <div className="lk"><span>Logo</span>
        <span className="lk-row"><button type="button" className="btn" onClick={() => file.current?.click()}>Choose a picture</button>
          {(logo || (logo === undefined && s.logo > 0)) && <button type="button" className="link" onClick={() => setLogo(s.logo ? null : undefined)}>Use the standard one</button>}</span>
        <input ref={file} type="file" accept="image/png,image/svg+xml,image/jpeg,image/webp" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        <small>Also for the browser tab and the phone icon.</small></div>
      <div className="lk"><span>Colour</span>
        <span className="theme-dots big" role="group" aria-label="Colour">{ACCENTS.map((a) => (
          <button type="button" key={a.id} style={{ background: a.color }} title={a.label} aria-label={a.label} aria-pressed={accent === a.id} onClick={() => setAccent(a.id)} />))}</span>
        <small>For everyone who hasn&apos;t picked their own.</small></div>
      <div className="lk"><span>People without a picture</span>
        <div className="seg" role="group" aria-label="People without a picture">{([["animals", "Animals", "animal:fox:1"], ["initials", "Initials", "init:6"]] as const).map(([k, t, code]) => (
          <button type="button" key={k} aria-pressed={people === k} onClick={() => setPeople(k)}><img src={draw(readCode(code)!, "Anna Keller")} alt="" width={22} height={22} />{t}</button>))}</div>
        <small>Everyone can choose their own in their profile.</small></div>
      <label>Welcome words<textarea value={welcome} maxLength={120} rows={2} onChange={(e) => setWelcome(e.target.value)} placeholder={WELCOME} /></label>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn primary" disabled={!changed || state === "saving"}>{state === "saving" ? "Saving…" : state === "saved" && !changed ? "Saved for everyone" : "Save for everyone"}</button>
    </form>
  );
}
