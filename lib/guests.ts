// Guest passes: a client or partner gets into ONE private room with a personal link and a 6-digit code, without an
// account and without the site password. The code is spent on first use and the pass is then tied to that device
// (a cookie with a secret only that device holds), so a forwarded link lets nobody else in. The room's owner can give
// a new code (another device of theirs) or remove the pass, which throws them out at once.
// Everything a guest does goes through viewer() -> who.guest, and isIn() lets a guest into their own room only.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { accessToken } from "./access";   // (access imports this file too; only used inside functions)

export const GUEST_COOKIE = "lvc_guest";
export type GuestRef = { id: number; channel: number };
export type GuestPass = { id: number; channel: number; name: string; by: number | null; created: number; expires: number | null;
  revoked: number | null; last: number | null; devices: number; codeWaiting: boolean; /** for the owner only */ link: string };

let ready = false;
function d() {
  const x = db();
  if (!ready) {
    x.exec(`CREATE TABLE IF NOT EXISTS guest_passes (id INTEGER PRIMARY KEY AUTOINCREMENT, channel INTEGER NOT NULL, name TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE, code TEXT, by INTEGER, created INTEGER NOT NULL, expires INTEGER, revoked INTEGER, last INTEGER)`);
    x.exec("CREATE TABLE IF NOT EXISTS guest_devices (pass INTEGER NOT NULL, key TEXT NOT NULL, added INTEGER NOT NULL, PRIMARY KEY (pass, key))");
    if (!(x.prepare("PRAGMA table_info(guest_passes)").all() as { name: string }[]).some((c) => c.name === "wrong"))
      x.exec("ALTER TABLE guest_passes ADD COLUMN wrong INTEGER NOT NULL DEFAULT 0");   // wrong codes typed since the last new one
    ready = true;
  }
  return x;
}

const hash = (what: string, s: string) => createHmac("sha256", accessToken("guest")).update(what + ":" + s).digest("base64url");
function same(a: string, b: string) { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); }
const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

type Row = { id: number; channel: number; name: string; token: string; code: string | null; by: number | null; created: number;
  expires: number | null; revoked: number | null; last: number | null; wrong: number };
const MAX_WRONG = 10;   // then the code is gone and they need a new one
const live = (r: Row | undefined): r is Row => !!r && !r.revoked && (!r.expires || r.expires > Date.now());
const toPass = (r: Row): GuestPass => ({ id: r.id, channel: r.channel, name: r.name, by: r.by, created: r.created, expires: r.expires,
  revoked: r.revoked, last: r.last, codeWaiting: !!r.code, link: "/g/" + r.token,
  devices: (d().prepare("SELECT COUNT(*) n FROM guest_devices WHERE pass = ?").get(r.id) as { n: number }).n });

/** A new pass: its link token and its code (shown once; only a hash is kept). */
export function createPass(channel: number, name: string, by: number, expires: number | null) {
  const token = randomBytes(9).toString("base64url"), code = newCode();
  const r = d().prepare("INSERT INTO guest_passes (channel, name, token, code, by, created, expires) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(channel, name, token, hash("code", code), by, Date.now(), expires);
  return { id: Number(r.lastInsertRowid), token, code };
}
/** A fresh code for the same pass (their other device); the old devices keep working. */
export function renewCode(id: number): string | null {
  const r = d().prepare("SELECT * FROM guest_passes WHERE id = ?").get(id) as Row | undefined;
  if (!live(r)) return null;
  const code = newCode();
  d().prepare("UPDATE guest_passes SET code = ?, wrong = 0 WHERE id = ?").run(hash("code", code), id);
  return code;
}
export function revokePass(id: number) { d().prepare("UPDATE guest_passes SET revoked = ? WHERE id = ? AND revoked IS NULL").run(Date.now(), id); }
export function passesOf(channel: number): GuestPass[] {
  return (d().prepare("SELECT * FROM guest_passes WHERE channel = ? ORDER BY created DESC").all(channel) as Row[]).map((r) => toPass({ ...r }));
}
export function getPass(id: number): GuestPass | null {
  const r = d().prepare("SELECT * FROM guest_passes WHERE id = ?").get(id) as Row | undefined;
  return r ? toPass({ ...r }) : null;
}
/** The pass behind a link, if it can still be used. */
export function passByToken(token: string): (GuestPass & { live: boolean }) | null {
  const r = d().prepare("SELECT * FROM guest_passes WHERE token = ?").get(token) as Row | undefined;
  return r ? { ...toPass({ ...r }), live: live(r) } : null;
}
/** Someone with a live pass has this name: nobody else may use it (the site's own guests, new passes). */
export function nameHasPass(name: string, except?: number): boolean {
  const rows = d().prepare("SELECT * FROM guest_passes WHERE lower(name) = lower(?)").all(name) as Row[];
  return rows.some((r) => live(r) && r.id !== except);
}

/** Link + code: spends the code and returns the cookie value for this device, or why not. */
export function enter(token: string, code: string): { cookie: string; pass: GuestPass } | { error: string } {
  const r = d().prepare("SELECT * FROM guest_passes WHERE token = ?").get(token) as Row | undefined;
  if (!live(r)) return { error: "This invitation has ended. Ask for a new one." };
  const c = code.replace(/\D/g, "");
  if (r.code && c.length === 6 && !same(r.code, hash("code", c)))
    d().prepare("UPDATE guest_passes SET wrong = wrong + 1, code = CASE WHEN wrong + 1 >= ? THEN NULL ELSE code END WHERE id = ?").run(MAX_WRONG, r.id);
  if (!r.code || c.length !== 6 || !same(r.code, hash("code", c))) return { error: r.code ? "That code isn't right." : "That code doesn't work anymore. Ask for a new one." };
  const key = randomBytes(24).toString("base64url");
  d().prepare("INSERT INTO guest_devices (pass, key, added) VALUES (?, ?, ?)").run(r.id, hash("device", key), Date.now());
  d().prepare("UPDATE guest_passes SET code = NULL, last = ? WHERE id = ?").run(Date.now(), r.id);
  return { cookie: `${r.id}.${key}`, pass: toPass({ ...r }) };
}

/** The guest behind a cookie, if the pass is live and this device belongs to it. */
export function guestOf(cookie: string | undefined): (GuestRef & { name: string }) | null {
  const m = /^(\d+)\.([\w-]{20,60})$/.exec(cookie ?? "");
  if (!m) return null;
  const r = d().prepare("SELECT * FROM guest_passes WHERE id = ?").get(Number(m[1])) as Row | undefined;
  if (!live(r)) return null;
  if (!d().prepare("SELECT 1 FROM guest_devices WHERE pass = ? AND key = ?").get(r.id, hash("device", m[2]))) return null;
  if (!r.last || Date.now() - r.last > 60_000) d().prepare("UPDATE guest_passes SET last = ? WHERE id = ?").run(Date.now(), r.id);
  return { id: r.id, channel: r.channel, name: r.name };
}
export const passLive = (id: number) => live(d().prepare("SELECT * FROM guest_passes WHERE id = ?").get(id) as Row | undefined);
