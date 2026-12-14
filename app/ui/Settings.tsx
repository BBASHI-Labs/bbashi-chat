"use client";
// Settings (the gear next to your name, and in the phone call bar), in four short pages: Voice (mic, speakers,
// talking, sensitivity, noise removal, sounds), Video (camera, share sharpness, data saver), Alerts (notifications,
// pop-ups over games) and App (its keys and start-up, or what the app adds). Changes apply at once, even mid-call.
import { errText } from "./errText";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Voice } from "./voice";
import { Avatar, Icon } from "./icons";
import { SiteLook } from "./SiteLook";
import { loadAvatars, squareJpeg, useAvatar } from "./avatars";
import { keyLabel, type PttKey } from "./ptt";
import { dbOf } from "./gate";
import { chime, loadSounds, saveSounds } from "./sounds";
import { AccountSettings } from "./AccountSettings";
import { Info } from "./Info";
import { Select } from "./Select";
import { loadAutoJoin, saveAutoJoin } from "./autoJoin";
import { askToNotify, loadNotify, saveNotify, type NotifyMode } from "./notify";
import { loadShareQuality, saveShareQuality, type ShareQuality } from "./voice";
import { appDownload, comboLabel, desktop, loadMuteKeys, loadPops, loginWords, saveMuteKeys, savePops, type Combo, type MuteKeys, type Pops } from "./desktop";
import { ACCENTS, BACKGROUNDS, getAccent, getChatBg, getTheme, setAccent, setChatBg, setTheme, type Theme } from "./theme";
import { PROJECT, site } from "@/lib/site";

// Mic level (bar) and the sensitivity line on one scale: -70 dB at the left, -20 dB at the right.
// Green while your voice gets through the gate, grey while it's held back.
export function Level({ voice }: { voice: Voice }) {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = bar.current;
      if (el) {
        el.style.width = `${Math.max(0, Math.min(100, ((dbOf(voice.micLevel()) + 70) / 50) * 100))}%`;
        el.classList.toggle("held", !voice.micOpen());
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [voice]);
  return (
    <span className="level" aria-hidden="true"><span ref={bar} />
      {voice.sensitivity > 0 && <i style={{ left: `${voice.sensitivity}%` }} />}
    </span>
  );
}

function Sensitivity({ voice }: { voice: Voice }) {
  const s = voice.sensitivity;
  return (
    <div className="srow col">
      <span className="srow-top"><span>Mic sensitivity</span><b>{s === 0 ? "Off" : s < 35 ? "Quiet sounds" : s < 70 ? "Normal speech" : "Loud speech only"}</b></span>
      {voice.channelId !== null ? <Level voice={voice} /> : null}
      <input type="range" min={0} max={100} step={1} value={s} aria-label="Mic sensitivity" onChange={(e) => voice.setSensitivity(Number(e.target.value))} />
      <small>{voice.channelId !== null ? "Slide right until the bar is green only while you talk: below the line nothing is sent." : "Cuts out keyboard and fan noise. Join voice to see your mic level while you set it."}</small>
    </div>
  );
}

/** One settings line: what it is (and a short grey note) on the left, its control on the right. */
function Row({ label, note, children }: { label: string; note?: React.ReactNode; children: React.ReactNode }) {
  return <div className="srow"><span className="srow-l">{label}{note && <small>{note}</small>}</span><span className="srow-c">{children}</span></div>;
}
function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}><i /></button>;
}

/** Device names without the clutter: "Default - MacBook Pro Microphone (Built-in)" -> "MacBook Pro Microphone · default". */
export function tidyDevice(label: string, id = "") {
  const t = label.replace(/^Default - /, "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "").replace(/\s*\((Built-in|Integrated)\)$/i, "").trim() || label;
  return id === "default" && t !== label ? `${t} · default` : t;
}
const devices = (list: { id: string; label: string }[]) => list.map((m) => ({ value: m.id, label: tidyDevice(m.label, m.id) }));

type Tab = "voice" | "video" | "alerts" | "app" | "site";
const TABS: [Tab, string][] = [["voice", "Voice"], ["video", "Video"], ["alerts", "Alerts"], ["app", "App"]];
const OWNER_TABS: [Tab, string][] = [...TABS, ["site", "This chat"]];
const GUEST_TABS: [Tab, string][] = [["voice", "Voice"], ["video", "Video"], ["alerts", "Alerts"], ["app", "About"]];

/** The little pointer under a panel, at the button that opened it (bottom left of the sidebar). On phones the
 *  panels are bottom sheets and it hides. Sets --nub-x on the panel; no anchor found -> no pointer. */
function useNub(anchor: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current, a = document.querySelector(anchor);
      if (!el) return;
      const r = a?.getBoundingClientRect(), box = el.getBoundingClientRect();
      const x = r && r.width ? r.left + r.width / 2 - box.left : -1;
      el.classList.toggle("nubbed", x > 16 && x < box.width - 16);
      el.style.setProperty("--nub-x", `${x}px`);
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [anchor]);
  return ref;
}

/** The tab row both panels use; the last tab opened comes back next time (this device). */
function useTab<T extends string>(key: string, tabs: [T, string][], first: T) {
  const [tab, setNow] = useState<T>(first);
  useEffect(() => { try { const t = localStorage.getItem(key) as T | null; if (t && tabs.some(([k]) => k === t)) setNow(t); } catch {} }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (t: T) => { setNow(t); try { localStorage.setItem(key, t); } catch {} };
  const bar = (
    <div className="set-tabs" role="tablist">
      {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => set(k)}>{l}</button>)}
    </div>
  );
  return [tab, set, bar] as const;
}

type PTab = "you" | "look" | "account";
const PTABS: [PTab, string][] = [["you", "You"], ["look", "Look"], ["account", "Account"]];

/** Your profile (a click on your own picture or name, bottom left), in three pages like Settings:
 *  You (picture, name, rank, sign out), Look (theme and colour) and Account (how you sign in, delete). */
export function Profile({ me, account, onClose, onChangeName }: { me: string; account: { id: number; name: string } | null; onClose: () => void; onChangeName: (name: string) => Promise<void> }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  const [tab, setTab, bar] = useTab<PTab>("lvc:profTab", PTABS, "you");
  const ref = useNub(".me .me-btn .avatar");
  return (
    <>
      <div className="sheet-scrim" onClick={onClose} />
      <div ref={ref} className="settings tabbed profile" role="dialog" aria-label="Your profile">
        <header><b>Your profile</b><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button></header>
        {bar}
        <div className="set-page" role="tabpanel">
          {tab === "you" && <>
            <Picture me={me} onRename={onChangeName} />
            <AccountSettings me={me} signedIn={!!account} part="you" onResetting={() => setTab("account")} />
          </>}
          {tab === "look" && <ThemePicker />}
          {tab === "account" && <AccountSettings me={me} signedIn={!!account} part="account" />}
        </div>
      </div>
    </>
  );
}

export function Settings({ voice, onClose, version = "", guest = false, owner = false }: { me?: string; account?: { id: number; name: string } | null; voice: Voice; onClose: () => void; version?: string;
  /** a guest (one room on a pass): no app to download, their pass only works in this browser */ guest?: boolean;
  /** the site owner: also the page for the chat's own name, logo and colour */ owner?: boolean }) {
  const [asked, setAsked] = useState(false);
  // Four short pages instead of one long list; the last one opened comes back next time (this device).
  const [tab, , bar] = useTab<Tab>("lvc:setTab", guest ? GUEST_TABS : owner ? OWNER_TABS : TABS, "voice");
  const ref = useNub(".me button[aria-label='Settings']");
  useEffect(() => { void voice.refreshDevices(); }, [voice.refreshDevices]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  const noNames = voice.mics.length > 0 && voice.mics.every((m) => !m.label || /^Microphone \d+$/.test(m.label));

  // Without mic permission, browsers list one unnamed mic: ask, then list them. The list is read while the mic is
  // still open (Safari and some phone browsers hide the names again once it is closed). Still no names after
  // that: the mic is blocked for this site, which only the browser's own settings can undo.
  const [blocked, setBlocked] = useState(false);
  const allow = async () => {
    setAsked(true); setBlocked(false);
    let s: MediaStream | null = null;
    try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { setBlocked(true); }
    await voice.refreshDevices();
    s?.getTracks().forEach((t) => t.stop());
  };

  return (
    <>
      <div className="sheet-scrim" onClick={onClose} />
      <div ref={ref} className="settings tabbed" role="dialog" aria-label="Settings">
        <header><b>Settings</b><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button></header>
        {bar}

        {tab === "voice" && <div className="set-page" role="tabpanel" aria-label="Voice">
          {noNames && (!asked
            ? <div className="srow col"><button className="btn" onClick={allow}>Show all microphones</button>
                <small>Until you allow the microphone, the browser shows only one, without its name.</small></div>
            : <div className="srow col"><small>{blocked
                ? "The microphone is blocked for this site. Allow it in the browser's site settings (the icon left of the address), then reload."
                : "The browser still doesn't share the names. Join voice once with your mic on, then look here again."}</small>
                <button className="btn" onClick={allow}>Try again</button></div>)}
          <AutoJoin />
          <Row label="Microphone">
            <Select label="Microphone" value={voice.micId || "default"} onChange={(v) => void voice.setMic(v)}
              options={voice.mics.length ? devices(voice.mics) : [{ value: "default", label: "Default" }]} />
          </Row>
          <Row label="Speakers" note={voice.canPickSpeaker ? undefined : "Change it in your computer's sound settings."}>
            {voice.canPickSpeaker
              ? <Select label="Speakers" value={voice.speakerId || "default"} onChange={(v) => void voice.setSpeaker(v)}
                  options={voice.speakers.length ? devices(voice.speakers) : [{ value: "default", label: "Default" }]} />
              : <span className="srow-val">System default</span>}
          </Row>
          <TalkPicker voice={voice} noApp={guest} />
          <Sensitivity voice={voice} />
          <Row label="Noise removal" note="Takes typing, sipping and fan noise out of your mic.">
            <Switch on={voice.noise} onChange={voice.setNoise} label="Noise removal" />
          </Row>
          <Sounds speaker={voice.speakerId} />
        </div>}

        {tab === "video" && <div className="set-page" role="tabpanel" aria-label="Video">
          <Row label="Camera" note={voice.cameras.length ? undefined : "No camera found (or not allowed yet)."}>
            {voice.cameras.length > 0 && <Select label="Camera" value={voice.camId || voice.cameras[0].id} onChange={(v) => void voice.setCam(v)} options={devices(voice.cameras)} />}
          </Row>
          <ShareSharpness saver={voice.dataSaver} />
          <Row label="Data saver" note="For mobile data or weak Wi-Fi: smaller video in and out. Voice stays the same.">
            <Switch on={voice.dataSaver} onChange={voice.setDataSaver} label="Data saver" />
          </Row>
        </div>}

        {tab === "alerts" && <div className="set-page" role="tabpanel" aria-label="Alerts">
          <NotifyPicker />
          <GamePops />
        </div>}

        {tab === "app" && <div className="set-page" role="tabpanel" aria-label={guest ? "About" : "App"}>{!guest && <AppPage />}<About version={version} /></div>}
        {tab === "site" && owner && <div className="set-page" role="tabpanel" aria-label="This chat"><SiteLook /></div>}
      </div>
    </>
  );
}

/** How sharp your screen shares go out (also in the share button's menu). */
function ShareSharpness({ saver }: { saver: boolean }) {
  const [q, setQ] = useState<ShareQuality>("720");
  useEffect(() => { setQ(loadShareQuality()); }, []);
  return (
    <div className="srow col">
      <span className="srow-top"><span>Your screen shares</span></span>
      <div className="seg" role="group" aria-label="Screen share sharpness">
        {(["720", "1080", "1440", "max"] as const).map((x) => (
          <button key={x} aria-pressed={q === x} onClick={() => { saveShareQuality(x); setQ(x); }}>{x === "max" ? "Max" : `${x}p`}</button>))}
      </div>
      <small>{saver ? "Data saver keeps them at 720p." : "Sharper uses more of your upload. 720p is smooth for most games. Changing it while you share applies straight away."}</small>
    </div>
  );
}

function ThemePicker() {
  const [theme, setT] = useState<Theme>("system");
  const [accent, setA] = useState("plain");
  const [bg, setB] = useState("none");
  useEffect(() => { setT(getTheme()); setA(getAccent()); setB(getChatBg()); }, []);
  return <>
    <div className="srow col">
      <span className="srow-top"><span>Light or dark</span></span>
      <div className="seg" role="group" aria-label="Light or dark">
        {([["system", "Auto"], ["light", "Light"], ["dark", "Dark"]] as const).map(([t, label]) => (
          <button key={t} aria-pressed={theme === t} onClick={() => { setTheme(t); setT(t); }}>{label}</button>))}
      </div>
      <small>Auto follows your device.</small>
    </div>
    <div className="srow col">
      <span className="srow-top"><span>Colour</span><b>{ACCENTS.find((a) => a.id === accent)?.label}</b></span>
      <span className="theme-dots big" role="group" aria-label="Colour">
        {ACCENTS.map((a) => (
          <button key={a.id} style={{ background: a.color }} title={a.label} aria-label={a.label} aria-pressed={accent === a.id}
            onClick={() => { setAccent(a.id); setA(a.id); }} />
        ))}
      </span>
      <small>Tints the whole app. Follows you to your other devices when you&apos;re signed in.</small>
    </div>
    <div className="srow col">
      <span className="srow-top"><span>Background</span><b>{BACKGROUNDS.find((b) => b.id === bg)?.label}</b></span>
      <div className="bg-pick" role="group" aria-label="Background">
        {BACKGROUNDS.map((b) => (
          <button key={b.id} aria-pressed={bg === b.id} onClick={() => { setChatBg(b.id); setB(b.id); }}>
            <span className="chatbg-swatch" data-bg={b.id} />{b.label}</button>))}
      </div>
      <small>The app's background (not the channel list), just for you. Drawn faintly in your colour.</small>
    </div>
  </>;
}

function Picture({ me, onRename }: { me: string; onRename?: (name: string) => Promise<void> }) {
  const [naming, setNaming] = useState(false);   // the name is being edited in place
  const [name, setName] = useState(me);
  const saveName = async () => {
    if (!onRename) return;
    setErr("");
    try { await onRename(name); setNaming(false); } catch (e) { setErr((e as Error).message); }
  };
  const has = !!useAvatar(me);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  const send = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/avatar", { method: "POST", headers: { "content-type": "image/jpeg" }, body: await squareJpeg(f) });
      if (!r.ok) setErr(await errText(r)); else await loadAvatars();
    } catch { setErr("Couldn't read that picture."); }
    setBusy(false);
    if (pick.current) pick.current.value = "";
  };
  const remove = async () => { setBusy(true); await fetch("/api/avatar", { method: "DELETE" }).catch(() => {}); await loadAvatars(); setBusy(false); };
  // the picture itself is the button (a pencil on it); a small ✕ on it removes it
  return (
    <div className="picture">
      <span className="pic-wrap">
        <button className="pic-btn" disabled={busy} onClick={() => pick.current?.click()} title={has ? "Change your picture" : "Add a picture"} aria-label={has ? "Change your picture" : "Add a picture"}>
          <Avatar name={me} size={64} />
          <span className="pic-badge">{busy ? "…" : <Icon name="pencil" size={12} />}</span>
        </button>
        {has && !busy && <button className="pic-x" onClick={remove} title="Remove your picture" aria-label="Remove your picture"><Icon name="x" size={11} /></button>}
      </span>
      <div>
        {naming
          ? <form className="name-edit" onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoFocus aria-label="Your name"
                onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setNaming(false); setName(me); setErr(""); } }} />
              <button className="icon-btn tiny ok" disabled={!name.trim()} aria-label="Save name"><Icon name="check" size={14} /></button>
            </form>
          : <b className="pic-name">{me}{onRename && <button className="icon-btn tiny" onClick={() => { setName(me); setNaming(true); }} title="Change your name" aria-label="Change your name"><Icon name="pencil" size={14} /></button>}</b>}
        {err && <small className="error">{err}</small>}
      </div>
      <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => void send(e.target.files?.[0])} />
    </div>
  );
}

/** Alerts page, only in the desktop app: the pop-ups over games and which kinds. */
function GamePops() {
  const d = desktop();
  const [v, setV] = useState<{ openAtLogin: boolean; overlay: boolean } | null>(null);
  const [pops, setPops] = useState<Pops>({ join: true, leave: true, share: true, mention: true });
  useEffect(() => { setPops(loadPops()); }, []);
  useEffect(() => { void d?.getSettings().then(setV); }, [d]);
  if (!d || !v) return null;
  const set = (on: boolean) => { d.setSetting("overlay", on); setV({ ...v, overlay: on }); };
  return <>
    <Row label="Pop-ups over games" note="A small note at the top right while you're in a game. Clicks go through to the game.">
      <Switch on={v.overlay} onChange={set} label="Pop-ups over games" />
    </Row>
    {v.overlay && <div className="pop-kinds" role="group" aria-label="Which pop-ups">
      {([["join", "Joins"], ["leave", "Leaves"], ["share", "Screen shares"], ["mention", "Messages"]] as const).map(([k, label]) =>
        <button key={k} type="button" className={"chip-toggle" + (pops[k] ? " on" : "")} aria-pressed={pops[k]}
          onClick={() => { const n = { ...pops, [k]: !pops[k] }; savePops(n); setPops(n); }}>{pops[k] && <Icon name="check" size={12} />}{label}</button>)}
    </div>}
  </>;
}

/** App page → About: where to read the rules, terms and privacy, the website of whoever runs this, and how to reach us. */
function About({ version }: { version: string }) {
  const { name, operator, place, contact, homepage } = site();
  const host = homepage && new URL(homepage).hostname;
  const d = desktop();
  const link = (href: string, label: string, note?: string, mark = "›") => (
    <a className="srow about-row" href={href} target="_blank" rel="noreferrer">
      <span className="srow-l">{label}{note && <small>{note}</small>}</span><span className="about-go" aria-hidden="true">{mark}</span>
    </a>
  );
  return <>
    <div className="set-sec">About</div>
    {homepage && link(homepage, "Our website", undefined, `${host} ↗`)}
    {link("/rules", "House rules", "What's OK here, and what isn't")}
    {link("/terms", "Terms of use")}
    {link("/privacy", "Privacy", "What we keep, and what we don't")}
    {link("/credits", "Credits", `Made by ${PROJECT.maker}, with the work of many others`)}
    {link(PROJECT.support, `Support ${PROJECT.name}`, "It's free. If you like it, you can leave a tip", "Ko-fi ↗")}
    {contact && link(`mailto:${contact}`, "Report a problem", contact, "✉")}
    <small className="hint about-ver">{name} {version}{d ? ` · app ${d.version}` : ""}{(operator || place) && ` · ${[operator, place].filter(Boolean).join(", ")}`}</small>
  </>;
}

/** App page: in the desktop app its keys and start-up; in a browser, what the app adds and where to get it. */
function AppPage() {
  const d = desktop();
  const [v, setV] = useState<{ openAtLogin: boolean; overlay: boolean } | null>(null);
  const [app, setApp] = useState<{ label: string; href: string } | null>(null);
  useEffect(() => { void d?.getSettings().then(setV); }, [d]);
  useEffect(() => {
    if (d) return;
    const a = appDownload();
    if (a) void fetch(a.href, { method: "HEAD" }).then((r) => { if (r.ok) setApp(a); }).catch(() => {});
  }, [d]);
  if (!d) return (
    <div className="app-pitch">
      <p>The {site().name} app adds what a browser can&apos;t:</p>
      <ul><li>Push to talk while you&apos;re in a game</li><li>Pop-ups over the game: who joined, who&apos;s sharing</li><li>Keys that mute or deafen you from anywhere</li></ul>
      {app ? <a className="btn primary" href={app.href} download><Icon name="download" size={16} /> {app.label}</a> : <small className="hint">Not ready for this computer yet.</small>}
    </div>
  );
  if (!v) return null;
  return <>
    <MuteKeysPicker />
    <Row label={`Start ${loginWords()}`}>
      <Switch on={v.openAtLogin} onChange={(on) => { d.setSetting("openAtLogin", on); setV({ ...v, openAtLogin: on }); }} label={`Start ${loginWords()}`} />
    </Row>
    {d.chooseServer && <Row label="Server" note={location.host}><button className="link" onClick={() => d.chooseServer!()}>Change</button></Row>}
  </>;
}

/** Desktop app: keys that mute your mic or deafen you from anywhere, also inside games. */
function MuteKeysPicker() {
  const [keys, setKeys] = useState<MuteKeys>({ mute: null, deaf: null });
  const [catching, setCatching] = useState<"" | "mute" | "deaf">("");
  useEffect(() => { setKeys(loadMuteKeys()); }, []);
  useEffect(() => {
    if (!catching) return;
    const k = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === "Escape") { setCatching(""); return; }
      if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;   // wait for the actual key
      const combo: Combo | null = e.key === "Backspace" || e.key === "Delete" ? null : { code: e.code, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, meta: e.metaKey };
      const n = { ...keys, [catching]: combo }; saveMuteKeys(n); setKeys(n); setCatching(""); desktop()?.setHotkeys?.(n);
    };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, [catching, keys]);
  return <>
    {(["mute", "deaf"] as const).map((w) => (
      <Row key={w} label={w === "mute" ? "Mute key" : "Deafen key"} note={w === "mute" ? "Works in games too." : undefined}>
        <span className="ptt-row">
          <kbd className={catching === w ? "catching" : ""}>{catching === w ? "Press keys… (Esc, ⌫ clears)" : comboLabel(keys[w])}</kbd>
          <button className="link" onClick={() => setCatching(catching === w ? "" : w)}>{catching === w ? "Cancel" : "Change"}</button>
        </span>
      </Row>))}
  </>;
}

/** "Notify me": everything / mentions / off (synced). Asks the browser for permission when it's needed. */
function NotifyPicker() {
  const [mode, setMode] = useState<NotifyMode>("mentions");
  useEffect(() => { setMode(loadNotify()); }, []);
  const set = (v: NotifyMode) => { saveNotify(v); setMode(v); if (v !== "off") void askToNotify(); };
  return (
    <div className="srow col">
      <span className="srow-top"><span>Notify me about messages</span></span>
      <div className="seg" role="group" aria-label="Notify me">
        {([["all", "Everything"], ["mentions", "Mentions"], ["off", "Off"]] as const).map(([v, l]) => (
          <button key={v} aria-pressed={mode === v} onClick={() => set(v)}>{l}</button>))}
      </div>
      <small>While {site().name} isn&apos;t in front. Mentions: @you, @here and replies to you.</small>
    </div>
  );
}

function AutoJoin() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(loadAutoJoin()), []);
  return (
    <Row label="Join the call when I open a room" note="Clicking a room puts you straight into its call. Not when you're already in a call somewhere else.">
      <Switch on={on} onChange={(v) => { setOn(v); saveAutoJoin(v); }} label="Join the call when I open a room" />
    </Row>
  );
}

function Sounds({ speaker }: { speaker: string }) {
  const [on, setOn] = useState(true);
  useEffect(() => { setOn(loadSounds()); }, []);
  return (
    <Row label="Join and leave sounds">
      <Switch on={on} onChange={(v) => { saveSounds(v); setOn(v); if (v) chime("join", speaker); }} label="Join and leave sounds" />
    </Row>
  );
}

function TalkPicker({ voice, noApp = false }: { voice: Voice; noApp?: boolean }) {
  const [catching, setCatching] = useState(false);
  const [app, setApp] = useState<{ label: string; href: string } | null>(null);
  const [pttStatus, setPttStatus] = useState("ok");   // Mac app: Accessibility permission for push to talk
  useEffect(() => {
    const a = noApp ? null : appDownload();
    if (a) void fetch(a.href, { method: "HEAD" }).then((r) => { if (r.ok) setApp(a); }).catch(() => {});
    return desktop()?.onPttStatus?.(setPttStatus);
  }, []);
  // "Change": the next key or non-left mouse button becomes the push-to-talk button. Esc or a left click cancels.
  useEffect(() => {
    if (!catching) return;
    const take = (k: PttKey) => { voice.setPttKey(k); setCatching(false); };
    const kd = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.code === "Escape") setCatching(false); else take({ kind: "key", code: e.code });
    };
    const md = (e: MouseEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.button === 0) setCatching(false); else take({ kind: "mouse", button: e.button });
    };
    const quiet = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
    const t = setTimeout(() => {   // after the click that started it
      addEventListener("keydown", kd, true); addEventListener("mousedown", md, true);
      addEventListener("contextmenu", quiet, true); addEventListener("auxclick", quiet, true);
    }, 0);
    return () => {
      clearTimeout(t);
      removeEventListener("keydown", kd, true); removeEventListener("mousedown", md, true);
      setTimeout(() => { removeEventListener("contextmenu", quiet, true); removeEventListener("auxclick", quiet, true); }, 300);
    };
  }, [catching, voice]);
  return (
    <div className="srow col">
      <span className="srow-top"><span>Talking</span></span>
      <div className="seg" role="group" aria-label="Talk mode">
        <button aria-pressed={voice.talkMode === "open"} onClick={() => voice.setTalkMode("open")}>Open mic</button>
        <button aria-pressed={voice.talkMode === "ptt"} onClick={() => voice.setTalkMode("ptt")}>Push to talk</button>
      </div>
      {voice.talkMode === "ptt" && (
        <>
          <div className="ptt-row">
            <span className="hk-l">Your key</span>
            <kbd className={catching ? "catching" : ""}>{catching ? "Press a key or mouse button…" : keyLabel(voice.pttKey)}</kbd>
            <button className="link" onClick={() => setCatching((c) => !c)}>{catching ? "Cancel" : "Change"}</button>
          </div>
          {desktop()
            ? (pttStatus === "needs-permission"
              ? <small className="hint warn-line"><button className="link" onClick={() => desktop()?.openAccessibility?.()}>Allow in Accessibility</button>
                  <Info label="Why">macOS only lets {site().name} hear your key in other apps once it&apos;s allowed under Privacy &amp; Security → Accessibility.</Info></small>
              : null)   // in the app it always works in games; nothing to say
            : voice.helper
            ? <small className="helper-on"><Icon name="check" size={14} /> Works in games (helper)</small>
            : <small className="hint ptt-games">{app ? <a className="link" href={app.href} download><Icon name="download" size={14} /> {app.label}</a> : "Only while this window is in front"}
                {!noApp && <Info label="Push to talk in games">A browser only hears your key while its window is in front. The {site().name} app hears it in games too, and shows who joins over the game.{app?.label === "Windows app" && <> Or just the small <a href="/downloads/BBASHI-Chat-PTT-Setup.exe" download>push-to-talk helper</a>.</>}</Info>}</small>}
        </>
      )}
      {voice.talkMode === "open" && <small>You&apos;re heard whenever you speak. Push to talk: only while you hold a key.</small>}
    </div>
  );
}
