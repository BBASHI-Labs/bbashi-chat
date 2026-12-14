"use client";
// Profile pictures: name -> a photo's version, or the code of a drawn one (lib/faces.ts). Fetched once and again
// whenever the live stream says someone changed theirs. Photos are cached by the browser for good (?v= changes).
// Someone without an account isn't on the list: their animal is worked out from the name.
import { useSyncExternalStore } from "react";
import { draw, givenCode, readCode } from "@/lib/faces";
import { site } from "@/lib/site";

let versions: Record<string, number | string> | null = null;   // null: not here yet
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export async function loadAvatars() {
  const r = await fetch("/api/avatar").catch(() => null);
  versions = r?.ok ? await r.json() : versions ?? {};
  subs.forEach((f) => f());
}
/** The owner switched between animals and initials: draw everyone again. */
export function redrawAvatars() { subs.forEach((f) => f()); }

export const avatarUrl = (name: string, v: number) => `/api/avatar?name=${encodeURIComponent(name)}&v=${v}`;
/** Their picture's address: a photo, or a drawn one. Empty until the list is here. */
export function avatarOf(name: string): string {
  if (!versions) return "";
  const v = versions[name];
  if (typeof v === "number") return avatarUrl(name, v);
  const l = readCode(v ?? givenCode(name))!;
  return draw(l.auto && site().people === "initials" ? { ...l, kind: "init" } : l, name);
}
/** What they have: "photo", the code of a drawn picture ("auto:…" when given), or "" until the list is here. */
export const avatarKind = (name: string): string => { const v = versions?.[name]; return !versions ? "" : typeof v === "number" ? "photo" : v ?? givenCode(name); };

export const useAvatar = (name: string) => useSyncExternalStore(subscribe, () => avatarOf(name), () => "");
export const useAvatarKind = (name: string) => useSyncExternalStore(subscribe, () => avatarKind(name), () => "");

/** Shrinks a picked image to a centred square (256 px) JPEG, so uploads stay tiny. */
export async function squareJpeg(file: File, size = 256): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size, size);
  ctx.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
  bmp.close();
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't read that picture."))), "image/jpeg", 0.85));
}
