// The BBASHI Chat desktop app (desktop/, Electron) loads this same site and adds a small bridge as
// window.bbashiDesktop (desktop/preload.cjs). In a normal browser there is none and nothing changes.
// What the app adds: push to talk that works inside games, a little overlay ("Bora joined voice")
// over games, game sound on window shares, its own tray icon.
import type { PttKey } from "./ptt";
import { avatarOf } from "./avatars";

export type Desktop = {
  version: string;
  platform?: "win32" | "darwin" | "linux";
  /** macOS: "needs-permission" until BBASHI Chat is allowed under Privacy & Security → Accessibility */
  onPttStatus?(cb: (status: string) => void): () => void;
  openAccessibility?(): void;
  setPttKey(key: PttKey | null): void;              // null: push to talk off (stop listening)
  /** Global mute / deafen keys (also inside games); onHotkey says which one was pressed. */
  setHotkeys?(keys: MuteKeys): void;
  onHotkey?(cb: (which: "mute" | "deaf") => void): () => void;
  onPtt(cb: (down: boolean) => void): () => void;   // the key went down / up, wherever focus is
  overlay(n: { text: string; name?: string; avatar?: string | null; kind: "join" | "leave" | "share" | "mention" }): void;
  setInCall(inCall: boolean): void;                 // tray icon gets its green dot
  getSettings(): Promise<{ openAtLogin: boolean; overlay: boolean }>;
  setSetting(key: "openAtLogin" | "overlay", value: boolean): void;
  /** Called with the version once an update is downloaded (from app 1.6x on; older apps lack it). */
  onUpdateReady?(cb: (version: string) => void): () => void;
  restartToUpdate?(): void;
  /** Look for an app update now (the app limits it to one look every 10 minutes). */
  checkUpdates?(): void;
  /** Newer apps: the page shows its own share picker. The windows and screens (pictures as data URLs)… */
  shareSources?(): Promise<{ canSound: boolean; list: ShareSource[] } | null>;
  /** …and the one picked; the next screen share right after uses it instead of the app's picker window. */
  shareChoose?(v: { id: string; sound: boolean }): void;
  /** Newer apps: opens the app's question which chat server to use. */
  chooseServer?(): void;
};
export type ShareSource = { id: string; name: string; screen: boolean; thumb: string; icon: string | null };

export const desktop = (): Desktop | null =>
  typeof window !== "undefined" ? ((window as unknown as { bbashiDesktop?: Desktop }).bbashiDesktop ?? null) : null;

/** The app download for this computer's system (none on phones, or inside the app). */
export function appDownload(): { label: string; href: string } | null {
  if (typeof navigator === "undefined" || desktop()) return null;
  const ua = navigator.userAgent;
  if (/Windows/.test(ua)) return { label: "Windows app", href: "/downloads/desktop/BBASHI-Chat-Setup.exe" };
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints < 2) return { label: "Mac app", href: "/downloads/desktop/BBASHI-Chat.dmg" };   // (iPads say Macintosh too)
  if (/Linux|X11/.test(ua) && !/Android/.test(ua)) return { label: "Linux app", href: "/downloads/desktop/BBASHI-Chat.AppImage" };
  return null;
}
/** "with Windows" / "when you log in" */
export const loginWords = () => (desktop()?.platform === "win32" ? "with Windows" : "when you log in");

/** A key with its modifiers, as the browser names it (KeyboardEvent.code). */
export type Combo = { code: string; ctrl: boolean; alt: boolean; shift: boolean; meta: boolean };
export type MuteKeys = { mute: Combo | null; deaf: Combo | null };
export const loadMuteKeys = (): MuteKeys => { try { return { mute: null, deaf: null, ...JSON.parse(localStorage.getItem("lvc:muteKeys") || "{}") }; } catch { return { mute: null, deaf: null }; } };
export const saveMuteKeys = (k: MuteKeys) => { try { localStorage.setItem("lvc:muteKeys", JSON.stringify(k)); } catch {} };
export function comboLabel(c: Combo | null) {
  if (!c) return "Not set";
  const mac = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);
  const key = c.code.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Numpad/, "Num ").replace("Backquote", "`").replace("Minus", "-").replace("Equal", "=").replace("Bracket", "").replace("Semicolon", ";").replace("Quote", "'").replace("Comma", ",").replace("Period", ".").replace("Slash", "/").replace("Backslash", "\\");
  return [c.ctrl && (mac ? "⌃" : "Ctrl"), c.alt && (mac ? "⌥" : "Alt"), c.shift && (mac ? "⇧" : "Shift"), c.meta && (mac ? "⌘" : "Win"), key].filter(Boolean).join(mac ? "" : " + ");
}

/** Which pop-ups over games you want (Settings; synced with your account as lvc:pops). */
export type Pops = { join: boolean; leave: boolean; share: boolean; mention: boolean };
export function loadPops(): Pops {
  try { return { join: true, leave: true, share: true, mention: true, ...JSON.parse(localStorage.getItem("lvc:pops") || "{}") }; } catch { return { join: true, leave: true, share: true, mention: true }; }
}
export const savePops = (p: Pops) => { try { localStorage.setItem("lvc:pops", JSON.stringify(p)); } catch {} };

/** Over-the-game note, with their picture when they have one (sent as data, the overlay has no cookies). */
export async function overlayNote(kind: "join" | "leave" | "share", name: string) {
  const d = desktop();
  if (!d || !loadPops()[kind]) return;
  const text = kind === "join" ? `${name} joined voice` : kind === "leave" ? `${name} left voice` : `${name} is sharing their screen`;
  let avatar: string | null = null;
  const url = avatarOf(name);
  if (url.startsWith("data:")) avatar = url;
  else if (url) {
    try {
      const b = await (await fetch(url)).blob();
      avatar = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(b); });
    } catch {}
  }
  d.overlay({ text, name, avatar, kind });
}
