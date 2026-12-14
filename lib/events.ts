// Live updates for every open page (Server-Sent Events): new messages, channel changes and who is
// in which voice channel. Presence is read from LiveKit when its webhooks say something changed (and every 30 s as a safety net).
import { EventEmitter } from "node:events";
import { voicePresence, type Presence } from "./livekit";
import { mayBeInCall } from "./callguard";
import { accountByName, addVoice, allRanks, markDay } from "./accounts";

export type LiveEvent =
  | { type: "message"; message: import("./db").Message }
  | { type: "message-update"; message: import("./db").Message }   // edited, deleted or reacted to
  | { type: "channels" }
  | { type: "guest-out" }   // to one guest page: its pass ended (sent by the stream itself)
  | { type: "avatars" }   // someone changed their profile picture
  | { type: "site"; site: import("./site").Site }   // the site owner changed its name, logo, colour or welcome line
  | { type: "emoji" }     // our own emoji/stickers changed
  | { type: "reports" }   // a message was reported (the site owner's pages only)
  | { type: "hello"; version: string }   // first thing on every (re)connect: which version the server runs
  | { type: "ranks" }     // an account was made, renamed or went up a rank
  | { type: "nudge"; channelId: number }   // a message in a locked channel this page can't open
  | { type: "presence"; presence: Presence }
  | { type: "recording"; recording: Record<number, { id: number; by: string; started: number }> }   // calls being recorded, per channel
  | { type: "viewers"; viewers: Viewers };

/** Per channel id: the names of people who have it open (any device), sorted. */
export type Viewers = Record<number, string[]>;

type Hub = { bus: EventEmitter; watchers: number; timer?: NodeJS.Timeout; last: string; presence: Presence;
  open: Map<string, { name: string; channel: number | null; at: number; seen: number }>; viewersTimer?: NodeJS.Timeout; lastViewers: string;
  voiceAt?: number; runs?: Map<string, number>; ranksAt?: number; lastRanks?: string; countTimer?: NodeJS.Timeout };
const g = globalThis as unknown as { __lvcHub?: Hub };
const hub: Hub = g.__lvcHub ??= { bus: new EventEmitter().setMaxListeners(0), watchers: 0, last: "{}", presence: {}, open: new Map(), lastViewers: "{}" };

// Who has which channel open: one entry per open page (client id), kept while its event stream lives.
// Each person shows once: if they have several pages open (or a closed one hasn't been noticed yet), only
// where they were most recently. Pages check in every 25 s; one silent for 70 s is dropped (behind Cloudflare
// a vanished page isn't always noticed through its stream).
export function currentViewers(): Viewers {
  const now = Date.now(), latest = new Map<string, { channel: number | null; at: number }>();
  for (const [client, v] of hub.open) {
    if (now - v.seen > 70_000) { hub.open.delete(client); continue; }
    const l = latest.get(v.name);
    if (!l || v.at > l.at) latest.set(v.name, { channel: v.channel, at: v.at });
  }
  const out: Record<number, Set<string>> = {};
  for (const [name, { channel }] of latest) if (channel !== null) (out[channel] ??= new Set()).add(name);
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort((a, b) => a.localeCompare(b))]));
}
function viewersChanged() {
  clearTimeout(hub.viewersTimer);   // batch bursts (page loads, quick channel hopping)
  hub.viewersTimer = setTimeout(() => {
    const v = currentViewers(), s = JSON.stringify(v);
    if (s !== hub.lastViewers) { hub.lastViewers = s; publish({ type: "viewers", viewers: v }); }
  }, 300);
}
export function setViewer(client: string, name: string, channel: number | null) {
  const old = hub.open.get(client), now = Date.now();
  // "at" moves only when the channel changes (that's where they went last); "seen" on every check-in
  hub.open.set(client, { name, channel, at: old && old.channel === channel && old.name === name ? old.at : now, seen: now });
  if (!old || old.channel !== channel || old.name !== name) viewersChanged();
}
export function dropViewer(client: string) { if (hub.open.delete(client)) viewersChanged(); }
export function hasViewer(client: string) { return hub.open.has(client); }

export function publish(e: LiveEvent) { hub.bus.emit("event", e); }

export function currentPresence(): Presence { return hub.presence; }

// Ranks: time in voice counts for accounts while someone else is in the call too (sitting alone doesn't).
// `runs` is how long each person has been in company without a break (their longest call).
function countVoice(p: Presence) {
  const now = Date.now(), dt = Math.min((now - (hub.voiceAt ?? now)) / 1000, 15);   // called every 10 s (see subscribe)
  hub.voiceAt = now;
  const runs = (hub.runs ??= new Map()), seen = new Set<string>();
  for (const people of Object.values(p)) {
    if (people.length < 2) continue;
    for (const person of people) {
      const a = accountByName(person.name);
      if (!a) continue;
      seen.add(person.id);
      if (!runs.has(person.id)) { runs.set(person.id, 0); continue; }   // just arrived: count from now, not from the last tick
      const run = (runs.get(person.id) ?? 0) + dt;
      runs.set(person.id, run);
      if (dt > 0) { addVoice(a.id, dt, run); markDay(a.id); }
    }
  }
  for (const id of [...runs.keys()]) if (!seen.has(id)) runs.delete(id);
  if (now - (hub.ranksAt ?? 0) > 60_000) {   // went up a rank? tell the pages (once a minute is plenty)
    hub.ranksAt = now;
    const r = JSON.stringify(allRanks());
    if (hub.lastRanks !== undefined && r !== hub.lastRanks) publish({ type: "ranks" });
    hub.lastRanks = r;
  }
}

export async function refreshPresence() {
  try {
    const p = await voicePresence(mayBeInCall);

    const s = JSON.stringify(p);
    if (s !== hub.last) { hub.last = s; hub.presence = p; publish({ type: "presence", presence: p }); }
  } catch { /* LiveKit down: keep the last known */ }
}

export function subscribe(fn: (e: LiveEvent) => void): () => void {
  hub.bus.on("event", fn);
  // Who is in voice comes from LiveKit's webhooks (app/api/livekit) the moment it changes; this slow check is only
  // a safety net. Time in voice is counted from what we already know, without asking LiveKit.
  if (hub.watchers++ === 0) {
    void refreshPresence();
    hub.timer = setInterval(() => { void refreshPresence(); viewersChanged(); }, 30_000);   // also sweeps silent pages
    hub.voiceAt = Date.now();
    hub.countTimer = setInterval(() => { try { countVoice(hub.presence); } catch { /* stats never break presence */ } }, 10_000);
  }
  return () => {
    hub.bus.off("event", fn);
    if (--hub.watchers === 0) { clearInterval(hub.timer); clearInterval(hub.countTimer); hub.timer = hub.countTimer = undefined; }
  };
}
