"use client";
// Push to talk: which button, kept on this device. A keyboard key (by its position, e.code) or a mouse
// button other than the left one (middle, right, and the two side buttons many mice have).
export type TalkMode = "open" | "ptt";
export type PttKey = { kind: "key"; code: string } | { kind: "mouse"; button: number };

export const DEFAULT_KEY: PttKey = { kind: "key", code: "Backquote" };

const read = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };

export const loadMode = (): TalkMode => (read("lvc:talk") === "ptt" ? "ptt" : "open");
export const saveMode = (m: TalkMode) => write("lvc:talk", m);
export function loadKey(): PttKey {
  try { const k = JSON.parse(read("lvc:pttKey")); if (k?.kind === "key" && typeof k.code === "string") return k; if (k?.kind === "mouse" && typeof k.button === "number") return k; } catch {}
  return DEFAULT_KEY;
}
export const saveKey = (k: PttKey) => write("lvc:pttKey", JSON.stringify(k));

const MOUSE = ["Left mouse", "Middle mouse", "Right mouse", "Mouse 4 (back)", "Mouse 5 (forward)"];
const NAMED: Record<string, string> = { Backquote: "` (backtick)", Space: "Space", CapsLock: "Caps Lock", Tab: "Tab",
  ShiftLeft: "Left Shift", ShiftRight: "Right Shift", ControlLeft: "Left Ctrl", ControlRight: "Right Ctrl",
  AltLeft: "Left Alt", AltRight: "Right Alt", MetaLeft: "Left ⌘/Win", MetaRight: "Right ⌘/Win", Backslash: "\\", Slash: "/",
  BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Minus: "-", Equal: "=" };
export function keyLabel(k: PttKey): string {
  if (k.kind === "mouse") return MOUSE[k.button] ?? `Mouse ${k.button + 1}`;
  if (NAMED[k.code]) return NAMED[k.code];
  if (/^Key[A-Z]$/.test(k.code)) return k.code.slice(3);
  if (/^Digit\d$/.test(k.code)) return k.code.slice(5);
  if (/^Numpad/.test(k.code)) return "Num " + k.code.slice(6);
  return k.code.replace(/([a-z])([A-Z])/g, "$1 $2");
}

/** Typing in a box shouldn't key the mic (unless it's a mouse button). */
export const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !["button", "checkbox", "radio", "range"].includes((t as HTMLInputElement).type)));
