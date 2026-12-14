// Everything the app keeps: channels, messages and uploaded files, all under DATA_DIR
// (/data in the container, ./data on dev). SQLite via Node's built-in module: no native deps.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";

export const DATA_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR ?? "data");
export const FILES_DIR = path.join(DATA_DIR, "files");

/** A channel as the server keeps it; `lock` is the password's salted hash (null: open to everyone),
 *  `creator` the name of whoever made it (null for the first channel). */
export type ChannelRow = { id: number; name: string; lock: string | null; created: number; creator: string | null;
  kind: "public" | "private"; owner: number | null; invite: string | null; inviteUntil: number | null; membersAdd: boolean } & Look;
import { COLORS, ICONS, type Look } from "./look";
export type { Allow, Look } from "./look";
/** A channel as a page sees it. house: one of the site's own channels (no owner account). mine: this person may change it
 *  (its owner; the site owner for house channels). member: in it (private). watching: the site owner looking into a private
 *  channel they're not in (reads only). invitedBy: added to it and not opened yet. */
export type Channel = { id: number; name: string; kind: "public" | "private"; house: boolean; owner: string | null; access: boolean; mine: boolean;
  member: boolean; members: number; watching: boolean; canAdd: boolean; invitedBy: string | null; creator: string | null } & Look;
export type Attachment = { id: string; name: string; size: number; type: string };
export type Message = {
  id: number; channelId: number; author: string; text: string; at: number; file: Attachment | null;
  replyTo?: { id: number; author: string; text: string } | null;   // the message it answers (a snippet)
  edited?: number | null;      // when it was last edited
  deleted?: boolean;           // removed by its author ("Message deleted" stays, so replies make sense)
  reactions?: Record<string, string[]>;   // emoji -> who
  rec?: RecInfo | null;        // a call recording (private channels): its state; the transcript is fetched on its own
};
/** A call recording as a chat message shows it. status: saving (making the sound file), transcribing, done, failed (no transcript). */
export type RecInfo = { id: number; by: string; started: number; duration: number; status: "saving" | "transcribing" | "done" | "failed"; expires: number; lines: number };
/** One line of a transcript: seconds from the start, who, what. */
export type RecLine = { t: number; e: number; name: string; text: string };
export { REACTIONS } from "./reactions";

const g = globalThis as unknown as { __lvcDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (g.__lvcDb) return g.__lvcDb;
  mkdirSync(FILES_DIR, { recursive: true });
  const d = new DatabaseSync(path.join(DATA_DIR, "chat.db"));
  d.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS channels (id INTEGER PRIMARY KEY, name TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY, channel INTEGER NOT NULL, author TEXT NOT NULL, text TEXT NOT NULL,
      at INTEGER NOT NULL, file_id TEXT, file_name TEXT, file_size INTEGER, file_type TEXT);
    CREATE INDEX IF NOT EXISTS messages_by_channel ON messages(channel, id);
    CREATE TABLE IF NOT EXISTS avatars (name TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL, updated INTEGER NOT NULL);
  `);
  const mcols = d.prepare("PRAGMA table_info(messages)").all() as { name: string }[];
  for (const [c, t] of [["reply_to", "INTEGER"], ["edited", "INTEGER"], ["deleted", "INTEGER"], ["rec", "INTEGER"]] as const)
    if (!mcols.some((x) => x.name === c)) d.exec(`ALTER TABLE messages ADD COLUMN ${c} ${t}`);
  // Call recordings (lib/recorder.ts): status recording | saving | transcribing | done | failed; transcript = JSON RecLine[].
  d.exec(`CREATE TABLE IF NOT EXISTS recordings (id INTEGER PRIMARY KEY, channel INTEGER NOT NULL, by TEXT NOT NULL, started INTEGER NOT NULL,
      ended INTEGER, status TEXT NOT NULL, duration REAL, people TEXT, transcript TEXT, message INTEGER, expires INTEGER)`);
  // Recording numbers are never used twice: a deleted recording's number came back for the next one, which then found the
  // old (deleted) message with that number, took it for its own and never showed up in the chat. The highest number ever
  // given out is kept here.
  d.exec("CREATE TABLE IF NOT EXISTS rec_seq (n INTEGER NOT NULL)");
  if (!d.prepare("SELECT n FROM rec_seq").get())
    d.prepare("INSERT INTO rec_seq (n) VALUES (MAX(COALESCE((SELECT MAX(id) FROM recordings), 0), COALESCE((SELECT MAX(rec) FROM messages), 0)))").run();
  d.exec("CREATE TABLE IF NOT EXISTS emoji (name TEXT PRIMARY KEY, kind TEXT NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL, by TEXT NOT NULL, updated INTEGER NOT NULL)");
  d.exec("CREATE TABLE IF NOT EXISTS reactions (message INTEGER NOT NULL, emoji TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (message, emoji, name))");
  const cols = d.prepare("PRAGMA table_info(channels)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "lock")) d.exec("ALTER TABLE channels ADD COLUMN lock TEXT");
  if (!cols.some((c) => c.name === "creator")) d.exec("ALTER TABLE channels ADD COLUMN creator TEXT");
  if (!cols.some((c) => c.name === "look")) d.exec("ALTER TABLE channels ADD COLUMN look TEXT");   // JSON: { icon, color, allow }
  // Own channels: public (everyone) or private (members only); owner = an account id (null: the site's own channels, run by the site owner).
  for (const [c, t] of [["kind", "TEXT NOT NULL DEFAULT 'public'"], ["owner", "INTEGER"], ["invite", "TEXT"], ["invite_until", "INTEGER"], ["members_add", "INTEGER NOT NULL DEFAULT 0"]] as const)
    if (!cols.some((x) => x.name === c)) d.exec(`ALTER TABLE channels ADD COLUMN ${c} ${t}`);
  d.exec(`CREATE TABLE IF NOT EXISTS channel_members (channel INTEGER NOT NULL, account INTEGER NOT NULL, added INTEGER NOT NULL, by INTEGER,
      seen INTEGER, PRIMARY KEY (channel, account));
    CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, message INTEGER NOT NULL, channel INTEGER NOT NULL, by TEXT NOT NULL,
      reason TEXT, at INTEGER NOT NULL, done INTEGER);`);
  // Channel passwords are gone: a locked channel becomes private (its maker's account owns it if there is one; else the site owner does).
  const locked = d.prepare("SELECT id, creator FROM channels WHERE lock IS NOT NULL").all() as { id: number; creator: string | null }[];
  for (const c of locked) {
    let owner: number | null = null;
    try { owner = (d.prepare("SELECT id FROM accounts WHERE name_key = ?").get((c.creator ?? "").trim().toLowerCase()) as { id: number } | undefined)?.id ?? null; } catch {}
    d.prepare("UPDATE channels SET kind = 'private', owner = ?, lock = NULL WHERE id = ?").run(owner, c.id);
  }
  const n = d.prepare("SELECT COUNT(*) AS n FROM channels").get() as { n: number };
  if (n.n === 0) d.prepare("INSERT INTO channels (name, created) VALUES (?, ?)").run("Hangout", Date.now());
  g.__lvcDb = d;
  return d;
}

/** The next number for a channel or an account. Never one that was used before: what's left of a deleted one (a guest's
 *  invitation, an email link, a call ticket) would work for the next one with its number. The highest number ever given
 *  out is kept in `ids`; the first time, it's the highest one found anywhere. */
export function nextId(kind: "channels" | "accounts"): number {
  const d = db();
  d.exec("CREATE TABLE IF NOT EXISTS ids (kind TEXT PRIMARY KEY, n INTEGER NOT NULL)");
  const top = (t: string, c: string) => (hasTable(t) ? (d.prepare(`SELECT MAX(${c}) AS n FROM ${t}`).get() as { n: number | null }).n ?? 0 : 0);
  const known = (d.prepare("SELECT n FROM ids WHERE kind = ?").get(kind) as { n: number } | undefined)?.n ?? 0;
  const n = 1 + Math.max(known, ...(kind === "channels"
    ? [top("channels", "id"), top("messages", "channel"), top("guest_passes", "channel"), top("reports", "channel"), top("recordings", "channel"), top("channel_members", "channel")]
    : [top("accounts", "id"), top("channels", "owner"), top("guest_passes", "by"), top("channel_members", "account"), top("email_tokens", "account")]));
  d.prepare("INSERT INTO ids (kind, n) VALUES (?, ?) ON CONFLICT(kind) DO UPDATE SET n = excluded.n").run(kind, n);
  return n;
}
export const hasTable = (t: string) => !!db().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);

type Raw = { id: number; name: string; lock: string | null; created: number; creator: string | null; look: string | null;
  kind: string; owner: number | null; invite: string | null; invite_until: number | null; members_add: number };
/** Only known icons, colours and switches get through, whatever a page sends. */
export function cleanLook(x: unknown): Look {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const a = (o.allow && typeof o.allow === "object" ? o.allow : {}) as Record<string, unknown>;
  const allow = { chat: a.chat !== false, voice: a.voice !== false, camera: a.camera !== false, screen: a.screen !== false };
  return {
    icon: ICONS.includes(o.icon as never) && o.icon !== "hash" ? (o.icon as string) : null,
    color: COLORS.includes(o.color as never) ? (o.color as string) : null,
    allow,
  };
}
function row(c: Raw): ChannelRow {
  let look: unknown = null;
  try { look = c.look ? JSON.parse(c.look) : null; } catch {}
  return { id: c.id, name: c.name, lock: c.lock, created: c.created, creator: c.creator, kind: c.kind === "private" ? "private" : "public",
    owner: c.owner ?? null, invite: c.invite && (c.invite_until ?? 0) > Date.now() ? c.invite : null, inviteUntil: c.invite_until ?? null,
    membersAdd: !!c.members_add, ...cleanLook(look) };
}

export function listChannels(): ChannelRow[] {
  return (db().prepare("SELECT * FROM channels ORDER BY id").all() as Raw[]).map(row);
}

export function getChannel(id: number): ChannelRow | undefined {
  const c = db().prepare("SELECT * FROM channels WHERE id = ?").get(id) as Raw | undefined;
  return c && row(c);
}

export function createChannel(name: string, creator: string, look: Look, kind: "public" | "private" = "public", owner: number | null = null): ChannelRow {
  const created = Date.now();
  const r = db().prepare("INSERT INTO channels (id, name, created, creator, look, kind, owner) VALUES (?, ?, ?, ?, ?, ?, ?)").run(nextId("channels"), name, created, creator, JSON.stringify(look), kind, owner);
  return getChannel(Number(r.lastInsertRowid))!;
}
export function setChannelKind(id: number, kind: "public" | "private") { db().prepare("UPDATE channels SET kind = ? WHERE id = ?").run(kind, id); }
export function setChannelOwner(id: number, owner: number | null) { db().prepare("UPDATE channels SET owner = ? WHERE id = ?").run(owner, id); }
export function setChannelInvite(id: number, invite: string | null, until: number | null) { db().prepare("UPDATE channels SET invite = ?, invite_until = ? WHERE id = ?").run(invite, until, id); }
export function setMembersAdd(id: number, on: boolean) { db().prepare("UPDATE channels SET members_add = ? WHERE id = ?").run(on ? 1 : 0, id); }
export function channelByInvite(token: string): ChannelRow | undefined {
  const c = db().prepare("SELECT * FROM channels WHERE invite = ? AND invite_until > ?").get(token, Date.now()) as Raw | undefined;
  return c && row(c);
}

// Members of private channels (accounts). seen = null until they've noticed being added (the sidebar card).
export type Member = { account: number; added: number; by: number | null; seen: number | null };
export function membersOf(channel: number): Member[] {
  return (db().prepare("SELECT account, added, by, seen FROM channel_members WHERE channel = ? ORDER BY added").all(channel) as Member[]).map((m) => ({ ...m }));
}
export function isMember(channel: number, account: number) { return !!db().prepare("SELECT 1 FROM channel_members WHERE channel = ? AND account = ?").get(channel, account); }
export function memberships(account: number): (Member & { channel: number })[] {
  return (db().prepare("SELECT channel, account, added, by, seen FROM channel_members WHERE account = ?").all(account) as (Member & { channel: number })[]).map((m) => ({ ...m }));
}
export function addMember(channel: number, account: number, by: number | null, seen = false) {
  db().prepare("INSERT OR IGNORE INTO channel_members (channel, account, added, by, seen) VALUES (?, ?, ?, ?, ?)").run(channel, account, Date.now(), by, seen ? Date.now() : null);
}
export function removeMember(channel: number, account: number) { db().prepare("DELETE FROM channel_members WHERE channel = ? AND account = ?").run(channel, account); }
export function markMemberSeen(channel: number, account: number) { db().prepare("UPDATE channel_members SET seen = ? WHERE channel = ? AND account = ? AND seen IS NULL").run(Date.now(), channel, account); }
export function channelsOwnedBy(account: number) { return (db().prepare("SELECT COUNT(*) AS n FROM channels WHERE owner = ?").get(account) as { n: number }).n; }
/** For the site owner's page: last message and how many. */
export function channelActivity(id: number): { messages: number; last: number | null } {
  const r = db().prepare("SELECT COUNT(*) AS n, MAX(at) AS last FROM messages WHERE channel = ? AND (deleted IS NULL OR deleted = 0)").get(id) as { n: number; last: number | null };
  return { messages: r.n, last: r.last };
}

// Reports: a member flags a message for the site owner.
export type Report = { id: number; message: number; channel: number; by: string; reason: string | null; at: number; done: number | null };
export function addReport(message: number, channel: number, by: string, reason: string | null) {
  db().prepare("INSERT INTO reports (message, channel, by, reason, at) VALUES (?, ?, ?, ?, ?)").run(message, channel, by, reason, Date.now());
}
export function listReports(): Report[] { return (db().prepare("SELECT * FROM reports ORDER BY done IS NOT NULL, at DESC LIMIT 100").all() as Report[]).map((x) => ({ ...x })); }
export function closeReport(id: number) { db().prepare("UPDATE reports SET done = ? WHERE id = ?").run(Date.now(), id); }
export function openReports() { return (db().prepare("SELECT COUNT(*) AS n FROM reports WHERE done IS NULL").get() as { n: number }).n; }

export function setChannelLook(id: number, look: Look) {
  db().prepare("UPDATE channels SET look = ? WHERE id = ?").run(JSON.stringify(look), id);
}

export function setChannelCreator(id: number, creator: string) {
  db().prepare("UPDATE channels SET creator = ? WHERE id = ?").run(creator, id);
}

export function setChannelLock(id: number, lock: string | null) {
  db().prepare("UPDATE channels SET lock = ? WHERE id = ?").run(lock, id);
}

export function renameChannel(id: number, name: string) {
  db().prepare("UPDATE channels SET name = ? WHERE id = ?").run(name, id);
}

export function deleteChannel(id: number): string[] {
  const files = db().prepare("SELECT file_id FROM messages WHERE channel = ? AND file_id IS NOT NULL").all(id) as { file_id: string }[];
  db().prepare("DELETE FROM reactions WHERE message IN (SELECT id FROM messages WHERE channel = ?)").run(id);
  db().prepare("DELETE FROM reports WHERE channel = ?").run(id);
  if (hasTable("guest_passes")) {   // its guests' invitations end with it
    db().prepare("DELETE FROM guest_devices WHERE pass IN (SELECT id FROM guest_passes WHERE channel = ?)").run(id);
    db().prepare("DELETE FROM guest_passes WHERE channel = ?").run(id);
  }
  db().prepare("DELETE FROM messages WHERE channel = ?").run(id);
  db().prepare("DELETE FROM channels WHERE id = ?").run(id);
  db().prepare("DELETE FROM channel_members WHERE channel = ?").run(id);
  db().prepare("DELETE FROM recordings WHERE channel = ?").run(id);
  return files.map((f) => f.file_id);
}

type Row = { id: number; channel: number; author: string; text: string; at: number;
  file_id: string | null; file_name: string | null; file_size: number | null; file_type: string | null;
  reply_to: number | null; edited: number | null; deleted: number | null; rec: number | null };

function toMessage(r: Row): Message {
  return { id: r.id, channelId: r.channel, author: r.author, text: r.deleted ? "" : r.text, at: r.at,
    file: r.file_id && !r.deleted ? { id: r.file_id, name: r.file_name!, size: r.file_size!, type: r.file_type! } : null,
    edited: r.edited, deleted: !!r.deleted, replyTo: null, reactions: {} };
}
/** Fills in reply snippets and reactions for a batch of messages (two queries, not one per message). */
function enrich(ms: Message[], rows: Row[]): Message[] {
  if (!ms.length) return ms;
  const replyIds = [...new Set(rows.map((r) => r.reply_to).filter((x): x is number => !!x))];
  if (replyIds.length) {
    const refs = db().prepare(`SELECT id, author, text, deleted FROM messages WHERE id IN (${replyIds.map(() => "?").join(",")})`).all(...replyIds) as
      { id: number; author: string; text: string; deleted: number | null }[];
    const by = new Map(refs.map((x) => [x.id, x]));
    rows.forEach((r, i) => { const x = r.reply_to ? by.get(r.reply_to) : undefined;
      if (r.reply_to) ms[i].replyTo = x ? { id: x.id, author: x.author, text: x.deleted ? "" : x.text.slice(0, 140) } : { id: r.reply_to, author: "", text: "" }; });
  }
  const recIds = rows.filter((r) => r.rec && !r.deleted).map((r) => r.rec!);
  if (recIds.length) {
    const rr = db().prepare(`SELECT * FROM recordings WHERE id IN (${recIds.map(() => "?").join(",")})`).all(...recIds) as RecRow[];
    const by = new Map(rr.map((x) => [x.id, recInfo(x)]));
    rows.forEach((r, i) => { if (r.rec && !r.deleted) ms[i].rec = by.get(r.rec) ?? null; });
  }
  const ids = ms.map((m) => m.id);
  const rs = db().prepare(`SELECT message, emoji, name FROM reactions WHERE message IN (${ids.map(() => "?").join(",")}) ORDER BY rowid`).all(...ids) as
    { message: number; emoji: string; name: string }[];
  const at = new Map(ms.map((m) => [m.id, m]));
  for (const x of rs) { const m = at.get(x.message)!; (m.reactions![x.emoji] ??= []).push(x.name); }
  return ms;
}
export function getMessage(id: number): Message | null {
  const r = db().prepare("SELECT * FROM messages WHERE id = ?").get(id) as Row | undefined;
  return r ? enrich([toMessage(r)], [r])[0] : null;
}
export function editMessage(id: number, text: string) {
  db().prepare("UPDATE messages SET text = ?, edited = ? WHERE id = ? AND deleted IS NULL").run(text, Date.now(), id);
}
/** Removes the words (and the file) but keeps a "Message deleted" marker, so replies still make sense. Returns the file id to remove. */
export function deleteMessage(id: number): string | null {
  const r = db().prepare("SELECT file_id, rec FROM messages WHERE id = ?").get(id) as { file_id: string | null; rec: number | null } | undefined;
  if (r?.rec) db().prepare("DELETE FROM recordings WHERE id = ?").run(r.rec);   // its transcript goes with it
  db().prepare("UPDATE messages SET deleted = 1, text = '', file_id = NULL, file_name = NULL, file_size = NULL, file_type = NULL WHERE id = ?").run(id);
  db().prepare("DELETE FROM reactions WHERE message = ?").run(id);
  return r?.file_id ?? null;
}
export function toggleReaction(id: number, emoji: string, name: string) {
  const has = db().prepare("SELECT 1 FROM reactions WHERE message = ? AND emoji = ? AND name = ?").get(id, emoji, name);
  if (has) db().prepare("DELETE FROM reactions WHERE message = ? AND emoji = ? AND name = ?").run(id, emoji, name);
  else db().prepare("INSERT INTO reactions (message, emoji, name) VALUES (?, ?, ?)").run(id, emoji, name);
}

export function listMessages(channel: number, before?: number, limit = 60): Message[] {
  const rows = (before
    ? db().prepare("SELECT * FROM messages WHERE channel = ? AND id < ? ORDER BY id DESC LIMIT ?").all(channel, before, limit)
    : db().prepare("SELECT * FROM messages WHERE channel = ? ORDER BY id DESC LIMIT ?").all(channel, limit)) as Row[];
  rows.reverse();
  return enrich(rows.map(toMessage), rows);
}

export function addMessage(channel: number, author: string, text: string, file: Attachment | null, replyTo: number | null = null): Message {
  const at = Date.now();
  const r = db().prepare(
    "INSERT INTO messages (channel, author, text, at, file_id, file_name, file_size, file_type, reply_to) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(channel, author, text, at, file?.id ?? null, file?.name ?? null, file?.size ?? null, file?.type ?? null, replyTo);
  return getMessage(Number(r.lastInsertRowid))!;
}

// Call recordings
export type RecRow = { id: number; channel: number; by: string; started: number; ended: number | null; status: string; duration: number | null;
  people: string | null; transcript: string | null; message: number | null; expires: number | null };
function recInfo(r: RecRow): RecInfo {
  let lines = 0;
  try { lines = r.transcript ? (JSON.parse(r.transcript) as unknown[]).length : 0; } catch {}
  return { id: r.id, by: r.by, started: r.started, duration: r.duration ?? 0, expires: r.expires ?? r.started + 30 * 86400_000, lines,
    status: (["saving", "transcribing", "done", "failed"].includes(r.status) ? r.status : "saving") as RecInfo["status"] };
}
export function newRecording(channel: number, by: string): number {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const n = 1 + Math.max((d.prepare("SELECT n FROM rec_seq").get() as { n: number }).n,
      (d.prepare("SELECT COALESCE(MAX(id), 0) m FROM recordings").get() as { m: number }).m, (d.prepare("SELECT COALESCE(MAX(rec), 0) m FROM messages").get() as { m: number }).m);
    d.prepare("UPDATE rec_seq SET n = ?").run(n);
    d.prepare("INSERT INTO recordings (id, channel, by, started, status) VALUES (?, ?, ?, ?, 'recording')").run(n, channel, by, Date.now());
    d.exec("COMMIT");
    return n;
  } catch (e) { d.exec("ROLLBACK"); throw e; }
}
export function getRecording(id: number): RecRow | undefined {
  const r = db().prepare("SELECT * FROM recordings WHERE id = ?").get(id) as RecRow | undefined;
  return r && { ...r };
}
export function recordingsWhere(status: string[]): RecRow[] {
  return (db().prepare(`SELECT * FROM recordings WHERE status IN (${status.map(() => "?").join(",")})`).all(...status) as RecRow[]).map((r) => ({ ...r }));
}
export function updateRecording(id: number, x: Partial<Omit<RecRow, "id">>) {
  const keys = Object.keys(x) as (keyof typeof x)[];
  if (!keys.length) return;
  db().prepare(`UPDATE recordings SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => (x[k] ?? null) as string | number | null), id);
}
export function deleteRecordingRow(id: number) { db().prepare("DELETE FROM recordings WHERE id = ?").run(id); }
/** The chat message for a recording: posted by whoever started it, when it stops (the sound file follows) or with its file. */
export function addRecMessage(channel: number, by: string, rec: number, file: Attachment | null, at = Date.now()): Message {
  const r = db().prepare("INSERT INTO messages (channel, author, text, at, file_id, file_name, file_size, file_type, rec) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?)")
    .run(channel, by, at, file?.id ?? null, file?.name ?? null, file?.size ?? null, file?.type ?? null, rec);
  return getMessage(Number(r.lastInsertRowid))!;
}
/** The recording's sound file, once it is made (its card was posted when it stopped). */
export function setMessageFile(id: number, file: Attachment) {
  db().prepare("UPDATE messages SET file_id = ?, file_name = ?, file_size = ?, file_type = ? WHERE id = ? AND COALESCE(deleted, 0) = 0").run(file.id, file.name, file.size, file.type, id);
}
/** The recording's own chat message: in its channel and not deleted (never an older one that once had the same number). */
export function messageIdOfRec(rec: number, channel?: number): number | null {
  const ch = channel ?? (db().prepare("SELECT channel FROM recordings WHERE id = ?").get(rec) as { channel: number } | undefined)?.channel;
  if (ch === undefined) return null;
  return (db().prepare("SELECT id FROM messages WHERE rec = ? AND channel = ? AND COALESCE(deleted, 0) = 0").get(rec, ch) as { id: number } | undefined)?.id ?? null;
}

export function getFile(id: string): (Attachment & { channel: number }) | undefined {
  const r = db().prepare("SELECT channel, file_id, file_name, file_size, file_type FROM messages WHERE file_id = ?").get(id) as
    | { channel: number; file_id: string; file_name: string; file_size: number; file_type: string } | undefined;
  return r && { channel: r.channel, id: r.file_id, name: r.file_name, size: r.file_size, type: r.file_type };
}

// Profile pictures, one per name (names are how people know each other here): a photo (a small square image, shrunk in
// the browser before it is sent), or the code of a drawn one (lib/faces.ts) with type "pick" (chosen) or "auto" (given).
const text = (d: Uint8Array) => Buffer.from(d).toString("utf8");
export function setAvatar(name: string, type: string, data: Uint8Array): number {
  const at = Date.now();
  db().prepare("INSERT INTO avatars (name, type, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET type = excluded.type, data = excluded.data, updated = excluded.updated").run(name, type, data, at);
  return at;
}
export const setDrawn = (name: string, code: string, type: "pick" | "auto") => setAvatar(name, type, new Uint8Array(Buffer.from(code)));
/** Someone's photo (null when they have none, or a drawn picture). */
export function getAvatar(name: string): { type: string; data: Uint8Array; updated: number } | null {
  const r = db().prepare("SELECT type, data, updated FROM avatars WHERE name = ? AND type LIKE 'image/%'").get(name) as { type: string; data: Uint8Array; updated: number } | undefined;
  return r ? { type: r.type, data: r.data, updated: r.updated } : null;
}
export function deleteAvatar(name: string) { db().prepare("DELETE FROM avatars WHERE name = ?").run(name); }
/** name -> a photo's version (last change, for picture URLs that cache forever) or a drawn picture's code. */
export function avatarVersions(): Record<string, number | string> {
  const rows = db().prepare("SELECT name, updated, type, CASE WHEN type LIKE 'image/%' THEN NULL ELSE data END AS code FROM avatars").all() as { name: string; updated: number; code: Uint8Array | null }[];
  return Object.fromEntries(rows.map((r) => [r.name, r.code ? text(r.code) : r.updated]));
}
/** Everyone who wrote in a channel. */
export const authorsIn = (channel: number) => (db().prepare("SELECT DISTINCT author FROM messages WHERE channel = ?").all(channel) as { author: string }[]).map((r) => r.author);

// Our own emoji and stickers (:name:), uploaded by anyone past the password; only the uploader removes one.
export type OwnEmoji = { name: string; kind: "emoji" | "sticker"; by: string; v: number };
export function listEmoji(): OwnEmoji[] {
  const rows = db().prepare("SELECT name, kind, by, updated FROM emoji ORDER BY name").all() as { name: string; kind: string; by: string; updated: number }[];
  return rows.map((r) => ({ name: r.name, kind: r.kind === "sticker" ? "sticker" : "emoji", by: r.by, v: r.updated }));
}
export function getEmoji(name: string): { type: string; data: Uint8Array; by: string } | null {
  const r = db().prepare("SELECT type, data, by FROM emoji WHERE name = ?").get(name) as { type: string; data: Uint8Array; by: string } | undefined;
  return r ? { type: r.type, data: r.data, by: r.by } : null;
}
export function addEmoji(name: string, kind: "emoji" | "sticker", type: string, data: Uint8Array, by: string) {
  db().prepare("INSERT INTO emoji (name, kind, type, data, by, updated) VALUES (?, ?, ?, ?, ?, ?)").run(name, kind, type, data, by, Date.now());
}
export function deleteEmoji(name: string) { db().prepare("DELETE FROM emoji WHERE name = ?").run(name); }
