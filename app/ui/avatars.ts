"use client";
// Profile pictures: who has one (name -> version), fetched once and again whenever the live stream
// says someone changed theirs. Pictures themselves are cached by the browser for good (?v= changes).
import { useSyncExternalStore } from "react";

let versions: Record<string, number> = {};
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export async function loadAvatars() {
  const r = await fetch("/api/avatar").catch(() => null);
  if (!r?.ok) return;
  versions = await r.json();
  subs.forEach((f) => f());
}

export const avatarUrl = (name: string, v: number) => `/api/avatar?name=${encodeURIComponent(name)}&v=${v}`;
/** Their picture's address if they have one (outside React). */
export const avatarOf = (name: string): string | null => (versions[name] ? avatarUrl(name, versions[name]) : null);

export function useAvatar(name: string): string | null {
  const v = useSyncExternalStore(subscribe, () => versions[name] ?? 0, () => 0);
  return v ? avatarUrl(name, v) : null;
}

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
