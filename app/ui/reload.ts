"use client";
// Opening the app starts with no channel: people pick one. Only the app's own reloads (a new version,
// synced settings, a new name) bring you back to the channel you had open, in that tab.
const KEEP = "lvc:keep";

/** Reload this page and come back to the open channel (the last one picked, kept in lvc:channel). */
export function reloadHere() {
  try { const c = localStorage.getItem("lvc:channel"); if (c) sessionStorage.setItem(KEEP, c); } catch {}
  location.reload();
}

/** After reloadHere: the channel to reopen (once), else 0. */
export function keptChannel(): number {
  try { const c = Number(sessionStorage.getItem(KEEP)); sessionStorage.removeItem(KEEP); return c || 0; } catch { return 0; }
}
