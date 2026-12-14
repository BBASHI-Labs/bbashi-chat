// Accounts (optional). Guests still come in with the site password and a typed name; an account keeps
// that name for one person, carries their settings to every device and earns a rank.
// Ways in: password, passkey, email link, or Discord/Google/Microsoft/Apple (identities table).
// A signed-in account also counts as being let in (it was made by someone already in).
import { TERMS_VERSION } from "./terms";
import { RANKS, VOICE_PER_HOUR, PER_MESSAGE, MESSAGES_A_DAY, PER_DAY } from "./ranks";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { db, hasTable, nextId } from "./db";
import { nameHasPass } from "./guests";   // (guests imports access, which imports this file: only used inside functions)

export type Account = { id: number; name: string; email: string | null; emailOk: boolean; hasPassword: boolean; created: number };
type Row = { id: number; name: string; email: string | null; email_ok: number; pw: string | null; created: number };

export const SESSION_COOKIE = "lvc_acct";
export const SESSION_DAYS = 400;

let ready = false;
function d() {
  const x = db();
  if (ready) return x;
  x.exec(`
    CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
      email TEXT UNIQUE, email_ok INTEGER NOT NULL DEFAULT 0, pw TEXT, created INTEGER NOT NULL,
      settings TEXT, settings_at INTEGER NOT NULL DEFAULT 0,
      voice_s INTEGER NOT NULL DEFAULT 0, longest_s INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, account INTEGER NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, account INTEGER NOT NULL, pubkey BLOB NOT NULL, counter INTEGER NOT NULL,
      transports TEXT, label TEXT, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS identities (provider TEXT NOT NULL, subject TEXT NOT NULL, account INTEGER NOT NULL, created INTEGER NOT NULL,
      PRIMARY KEY (provider, subject));
    CREATE TABLE IF NOT EXISTS account_days (account INTEGER NOT NULL, day TEXT NOT NULL, PRIMARY KEY (account, day));
  `);
  const cols = x.prepare("PRAGMA table_info(accounts)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "via")) x.exec("ALTER TABLE accounts ADD COLUMN via TEXT");   // how it was made: password, passkey, email, discord, ...
  if (!cols.some((c) => c.name === "blocked")) x.exec("ALTER TABLE accounts ADD COLUMN blocked INTEGER");   // when the site owner blocked it (null: not)
  // which version of the terms of use it agreed to, and when (lib/terms.ts)
  if (!cols.some((c) => c.name === "terms_v")) x.exec("ALTER TABLE accounts ADD COLUMN terms_v INTEGER; ALTER TABLE accounts ADD COLUMN terms_at INTEGER");
  x.exec("CREATE TABLE IF NOT EXISTS voice_days (account INTEGER NOT NULL, day TEXT NOT NULL, seconds INTEGER NOT NULL, PRIMARY KEY (account, day))");
  x.exec("CREATE TABLE IF NOT EXISTS retired_names (name_key TEXT PRIMARY KEY, name TEXT NOT NULL)");   // deleted accounts' names (see nameTaken)
  ready = true;
  return x;
}

export const nameKey = (name: string) => name.trim().toLowerCase();
const toAccount = (r: Row): Account => ({ id: r.id, name: r.name, email: r.email, emailOk: !!r.email_ok, hasPassword: !!r.pw, created: r.created });
const COLS = "id, name, email, email_ok, pw, created";

export function accountById(id: number): Account | null {
  const r = d().prepare(`SELECT ${COLS} FROM accounts WHERE id = ?`).get(id) as Row | undefined;
  return r ? toAccount(r) : null;
}
export function accountByName(name: string): Account | null {
  const r = d().prepare(`SELECT ${COLS} FROM accounts WHERE name_key = ?`).get(nameKey(name)) as Row | undefined;
  return r ? toAccount(r) : null;
}
export function accountByEmail(email: string): Account | null {
  const r = d().prepare(`SELECT ${COLS} FROM accounts WHERE email = ?`).get(email.trim().toLowerCase()) as Row | undefined;
  return r ? toAccount(r) : null;
}
/** Can't be used by someone new: an account has it, a guest with an invitation has it, or a deleted account wrote messages
 *  under it (whoever took that name could change them). */
export const nameTaken = (name: string) => !!accountByName(name) || nameRetired(name) || nameHasPass(name);
export function nameRetired(name: string): boolean {
  const r = d().prepare("SELECT name FROM retired_names WHERE name_key = ?").get(nameKey(name)) as { name: string } | undefined;
  return !!r && !!d().prepare("SELECT 1 FROM messages WHERE author = ? LIMIT 1").get(r.name);
}
/** Account names for "add people" (names only). */
export function accountNames(): { id: number; name: string }[] {
  return (d().prepare("SELECT id, name FROM accounts ORDER BY name_key").all() as { id: number; name: string }[]).map((r) => ({ id: r.id, name: r.name }));
}

export type Via = "password" | "passkey" | "email" | "discord" | "google" | "microsoft" | "apple";
/** The terms version this account agreed to (0: none yet), and recording a new agreement. */
export function termsAgreed(id: number): number {
  return (d().prepare("SELECT terms_v FROM accounts WHERE id = ?").get(id) as { terms_v: number | null } | undefined)?.terms_v ?? 0;
}
export function agreeTerms(id: number, version: number) {
  d().prepare("UPDATE accounts SET terms_v = ?, terms_at = ? WHERE id = ?").run(version, Date.now(), id);
}

export function createAccount(name: string, opts: { password?: string; email?: string; emailOk?: boolean; via: Via }): Account {
  const r = d().prepare("INSERT INTO accounts (id, name, name_key, email, email_ok, pw, created, via) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(nextId("accounts"), name, nameKey(name), opts.email?.toLowerCase() ?? null, opts.emailOk ? 1 : 0, opts.password ? hashPassword(opts.password) : null, Date.now(), opts.via);
  // made on a screen that says "by coming in you agree to the terms of use": record it
  agreeTerms(Number(r.lastInsertRowid), TERMS_VERSION);
  return accountById(Number(r.lastInsertRowid))!;
}

/** Renaming carries everything said and made under the old name along (it's the same person). */
export function renameAccount(id: number, name: string) {
  const old = accountById(id);
  if (!old) return;
  const x = d();
  x.exec("BEGIN");
  try {
    x.prepare("UPDATE accounts SET name = ?, name_key = ? WHERE id = ?").run(name, nameKey(name), id);
    x.prepare("UPDATE messages SET author = ? WHERE author = ?").run(name, old.name);
    x.prepare("UPDATE channels SET creator = ? WHERE creator = ?").run(name, old.name);
    x.prepare("DELETE FROM avatars WHERE name = ? AND EXISTS (SELECT 1 FROM avatars WHERE name = ?)").run(name, old.name);
    x.prepare("UPDATE avatars SET name = ? WHERE name = ?").run(name, old.name);
    x.exec("COMMIT");
  } catch (e) { x.exec("ROLLBACK"); throw e; }
}

export function deleteAccount(id: number) {
  const x = d();
  for (const t of ["sessions", "passkeys", "identities", "account_days", "voice_days", "channel_members"]) x.prepare(`DELETE FROM ${t} WHERE account = ?`).run(id);
  if (hasTable("email_tokens")) x.prepare("DELETE FROM email_tokens WHERE account = ?").run(id);
  const a = accountById(id);
  if (a) x.prepare("INSERT OR REPLACE INTO retired_names (name_key, name) VALUES (?, ?)").run(nameKey(a.name), a.name);
  x.prepare("UPDATE channels SET owner = NULL WHERE owner = ?").run(id);   // their own channels go to the site owner
  x.prepare("DELETE FROM accounts WHERE id = ?").run(id);
}

// Passwords: scrypt with a salt per account.
export function hashPassword(pw: string) {
  const salt = randomBytes(16).toString("base64url");
  return "s1$" + salt + "$" + scryptSync(pw, salt, 32, { N: 16384 }).toString("base64url");
}
export function passwordOk(id: number, pw: string): boolean {
  const r = d().prepare("SELECT pw FROM accounts WHERE id = ?").get(id) as { pw: string | null } | undefined;
  if (!r?.pw || !pw) return false;
  const [, salt, hash] = r.pw.split("$");
  const a = scryptSync(pw, salt, 32, { N: 16384 }), b = Buffer.from(hash, "base64url");
  return a.length === b.length && timingSafeEqual(a, b);
}
export const setPassword = (id: number, pw: string | null) => d().prepare("UPDATE accounts SET pw = ? WHERE id = ?").run(pw ? hashPassword(pw) : null, id);
export function setEmail(id: number, email: string | null, ok: boolean) {
  d().prepare("UPDATE accounts SET email = ?, email_ok = ? WHERE id = ?").run(email?.toLowerCase() ?? null, ok ? 1 : 0, id);
}

// Sessions: a random token in an httpOnly cookie; only its hash is kept.
const sha = (s: string) => createHash("sha256").update(s).digest("base64url");
export function newSession(account: number): string {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  d().prepare("INSERT INTO sessions (hash, account, created, seen) VALUES (?, ?, ?, ?)").run(sha(token), account, now, now);
  return token;
}
/** Is this browser signed into an account the site owner blocked? */
export const sessionBlocked = (token: string | undefined) => !!token
  && !!d().prepare("SELECT 1 FROM sessions s JOIN accounts a ON a.id = s.account WHERE s.hash = ? AND a.blocked IS NOT NULL").get(sha(token));
export function sessionAccount(token: string | undefined): Account | null {
  if (!token) return null;
  const s = d().prepare("SELECT s.account, s.seen FROM sessions s JOIN accounts a ON a.id = s.account WHERE s.hash = ? AND a.blocked IS NULL").get(sha(token)) as { account: number; seen: number } | undefined;
  if (!s) return null;
  if (Date.now() - s.seen > SESSION_DAYS * 864e5) { endSession(token); return null; }
  if (Date.now() - s.seen > 36e5) d().prepare("UPDATE sessions SET seen = ? WHERE hash = ?").run(Date.now(), sha(token));
  return accountById(s.account);
}
export const endSession = (token: string) => d().prepare("DELETE FROM sessions WHERE hash = ?").run(sha(token));
/** Signs out every device of the account, except the one with this token. */
export const endOtherSessions = (account: number, keep: string | undefined) =>
  d().prepare("DELETE FROM sessions WHERE account = ? AND hash <> ?").run(account, keep ? sha(keep) : "");
/** Is this token still signed in (not signed out, blocked or removed)? */
export const sessionLive = (token: string | undefined) => !!token
  && !!d().prepare("SELECT 1 FROM sessions s JOIN accounts a ON a.id = s.account WHERE s.hash = ? AND a.blocked IS NULL").get(sha(token));
/** Takes away every way in but the email address, and signs out every device. */
export function onlyByEmail(account: number) {
  d().prepare("UPDATE accounts SET pw = NULL WHERE id = ?").run(account);
  for (const t of ["sessions", "passkeys", "identities"]) d().prepare(`DELETE FROM ${t} WHERE account = ?`).run(account);
}

// Passkeys
export type Passkey = { id: string; account: number; pubkey: Uint8Array; counter: number; transports: string[]; label: string; created: number };
export function addPasskey(p: Omit<Passkey, "created">) {
  d().prepare("INSERT INTO passkeys (id, account, pubkey, counter, transports, label, created) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(p.id, p.account, p.pubkey, p.counter, JSON.stringify(p.transports), p.label, Date.now());
}
export function passkey(id: string): Passkey | null {
  const r = d().prepare("SELECT * FROM passkeys WHERE id = ?").get(id) as (Omit<Passkey, "transports"> & { transports: string }) | undefined;
  return r ? { ...r, pubkey: new Uint8Array(r.pubkey), transports: JSON.parse(r.transports || "[]") } : null;
}
export const passkeysOf = (account: number) =>
  (d().prepare("SELECT id, label, created, transports FROM passkeys WHERE account = ? ORDER BY created").all(account) as { id: string; label: string; created: number; transports: string }[])
    .map((r) => ({ id: r.id, label: r.label, created: r.created, transports: JSON.parse(r.transports || "[]") as string[] }));
export const bumpPasskey = (id: string, counter: number) => d().prepare("UPDATE passkeys SET counter = ? WHERE id = ?").run(counter, id);
export const removePasskey = (account: number, id: string) => d().prepare("DELETE FROM passkeys WHERE account = ? AND id = ?").run(account, id);

// Linked sign-ins (Discord, Google, Microsoft, Apple)
export function identityAccount(provider: string, subject: string): Account | null {
  const r = d().prepare("SELECT account FROM identities WHERE provider = ? AND subject = ?").get(provider, subject) as { account: number } | undefined;
  return r ? accountById(r.account) : null;
}
export function linkIdentity(account: number, provider: string, subject: string) {
  d().prepare("INSERT OR REPLACE INTO identities (provider, subject, account, created) VALUES (?, ?, ?, ?)").run(provider, subject, account, Date.now());
}
export const identitiesOf = (account: number) =>
  (d().prepare("SELECT provider FROM identities WHERE account = ? ORDER BY provider").all(account) as { provider: string }[]).map((r) => r.provider);
export const unlinkIdentity = (account: number, provider: string) => d().prepare("DELETE FROM identities WHERE account = ? AND provider = ?").run(account, provider);

/** How the account was made (older accounts: guessed from how they sign in). */
export function viaOf(id: number): Via | null {
  const r = d().prepare("SELECT via FROM accounts WHERE id = ?").get(id) as { via: string | null } | undefined;
  if (r?.via) return r.via as Via;
  const a = accountById(id);
  if (!a) return null;
  return (identitiesOf(id)[0] as Via | undefined) ?? (passkeysOf(id).length ? "passkey" : a.email && a.emailOk ? "email" : a.hasPassword ? "password" : null);
}

/** How many ways in an account has (never let someone remove the last one). */
export function waysIn(id: number): number {
  const a = accountById(id);
  if (!a) return 0;
  return (a.hasPassword ? 1 : 0) + (a.email && a.emailOk ? 1 : 0) + passkeysOf(id).length + identitiesOf(id).length;
}

// Settings that follow you to every device (device choices like the mic stay per device).
export const SYNCED = ["lvc:theme", "lvc:accent", "lvc:talk", "lvc:pttKey", "lvc:gate", "lvc:noise", "lvc:pops", "lvc:notify", "lvc:muteKeys", "lvc:sounds", "lvc:vols", "lvc:chatBg"] as const;
export function getSettings(id: number): { values: Record<string, string>; at: number } {
  const r = d().prepare("SELECT settings, settings_at FROM accounts WHERE id = ?").get(id) as { settings: string | null; settings_at: number } | undefined;
  let values: Record<string, string> = {};
  try { values = r?.settings ? JSON.parse(r.settings) : {}; } catch {}
  return { values, at: r?.settings_at ?? 0 };
}
export function saveSettings(id: number, raw: unknown): number {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const values: Record<string, string> = {};
  for (const k of SYNCED) if (typeof o[k] === "string" && (o[k] as string).length < 20000) values[k] = o[k] as string;
  const at = Date.now();
  d().prepare("UPDATE accounts SET settings = ?, settings_at = ? WHERE id = ?").run(JSON.stringify(values), at, id);
  return at;
}

// Ranks: lib/ranks.ts (shared with the page).
export { RANKS };

export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });   // 2026-11-28
export function markDay(account: number) { d().prepare("INSERT OR IGNORE INTO account_days (account, day) VALUES (?, ?)").run(account, today()); }

/** Voice time with others, from the presence poll (lib/events.ts). */
export function addVoice(account: number, seconds: number, run: number) {
  d().prepare("UPDATE accounts SET voice_s = voice_s + ?, longest_s = MAX(longest_s, ?) WHERE id = ?").run(Math.round(seconds), Math.round(run), account);
  d().prepare("INSERT INTO voice_days (account, day, seconds) VALUES (?, ?, ?) ON CONFLICT(account, day) DO UPDATE SET seconds = seconds + excluded.seconds").run(account, today(), Math.round(seconds));
}

export type Stats = { voiceS: number; longestS: number; messages: number; days: number; since: number; points: number;
  rank: number; rankName: string; next: string | null; progress: number };
const ZURICH_DAY = "date(at / 1000, 'unixepoch', '+1 hour')";   // close enough to Zurich time for counting days
export function statsOf(id: number): Stats | null {
  const a = d().prepare("SELECT name, created, voice_s, longest_s FROM accounts WHERE id = ?").get(id) as { name: string; created: number; voice_s: number; longest_s: number } | undefined;
  if (!a) return null;
  // messages count from before the account too (written under the same name)
  const perDay = d().prepare(`SELECT ${ZURICH_DAY} AS day, COUNT(*) AS n, MIN(at) AS first FROM messages WHERE author = ? GROUP BY day`).all(a.name) as { day: string; n: number; first: number }[];
  const days = new Set(perDay.map((r) => r.day));
  for (const r of d().prepare("SELECT day FROM account_days WHERE account = ?").all(id) as { day: string }[]) days.add(r.day);
  const messages = perDay.reduce((s, r) => s + r.n, 0);
  const chatPoints = perDay.reduce((s, r) => s + Math.min(r.n, MESSAGES_A_DAY) * PER_MESSAGE, 0);
  const points = Math.floor((a.voice_s / 3600) * VOICE_PER_HOUR + chatPoints + days.size * PER_DAY);
  let rank = 0;
  while (rank + 1 < RANKS.length && points >= RANKS[rank + 1].at) rank++;
  const next = RANKS[rank + 1];
  const progress = next ? (points - RANKS[rank].at) / (next.at - RANKS[rank].at) : 1;
  const since = Math.min(a.created, ...perDay.map((r) => r.first));
  return { voiceS: a.voice_s, longestS: a.longest_s, messages, days: days.size, since, points, rank, rankName: RANKS[rank].name,
    next: next?.name ?? null, progress: Math.max(0, Math.min(1, progress)) };
}

/** Everyone's rank, by name (for the little bars next to names). */
export function allRanks(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of d().prepare("SELECT id, name FROM accounts").all() as { id: number; name: string }[]) out[r.name] = statsOf(r.id)?.rank ?? 0;
  return out;
}

/** The site owner blocks or unblocks an account. Nobody can sign into it, and its sessions are kept but count as blocked:
 *  a browser that was signed in can't come back as a guest either (see viewer()). Unblocked, they work again. */
export function setBlocked(id: number, on: boolean) {
  d().prepare("UPDATE accounts SET blocked = ? WHERE id = ?").run(on ? Date.now() : null, id);
}
export const isBlockedId = (id: number) => !!d().prepare("SELECT 1 FROM accounts WHERE id = ? AND blocked IS NOT NULL").get(id);
export const isBlockedName = (name: string) => !!d().prepare("SELECT 1 FROM accounts WHERE name_key = ? AND blocked IS NOT NULL").get(nameKey(name));
export const accountsDb = d;
