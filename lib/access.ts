// Getting in. Two ways, both ending in the same access cookie:
//  - the password (ACCESS_PASSWORD), typed once on the front page (the name is asked next, on its own screen);
//  - an invite link /join/<code> (INVITE_CODE, or one made once and kept in DATA_DIR/invite.txt;
//    `npm run invite` prints it, `-- --new` changes it).
// The cookie holds a keyed hash of the password/code, never the secret itself, so changing either
// one signs everyone out who came in with it.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { cookies } from "next/headers";
import { DATA_DIR, getChannel, isMember, listChannels, memberships, membersOf, type Channel, type ChannelRow } from "./db";
import { SESSION_COOKIE, accountById, accountByName, nameRetired, sessionAccount, sessionBlocked, type Account } from "./accounts";
import { GUEST_COOKIE, guestOf, nameHasPass, type GuestRef } from "./guests";

export const ACCESS_COOKIE = "lvc_access";
export const NAME_COOKIE = "lvc_name";
export const YEAR = 60 * 60 * 24 * 365;

function fileSecret(name: string): string {
  const f = path.join(DATA_DIR, name);
  if (existsSync(f)) return readFileSync(f, "utf8").trim();
  mkdirSync(DATA_DIR, { recursive: true });
  const s = randomBytes(name === "invite.txt" ? 12 : 32).toString("base64url");
  writeFileSync(f, s + "\n", { mode: 0o600 });
  return s;
}

export const inviteCode = () => process.env.INVITE_CODE || fileSecret("invite.txt");
export const password = () => process.env.ACCESS_PASSWORD || "";
const pepper = () => fileSecret("cookie-key.txt");
export const accessToken = (secret: string) => createHmac("sha256", pepper()).update("access:" + secret).digest("base64url");

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export const codeMatches = (code: string | undefined) => !!code && same(code, inviteCode());
export const passwordMatches = (pw: string | undefined) => !!pw && !!password() && same(pw, password());

function hasAccess(cookie: string | undefined): boolean {
  if (!cookie) return false;
  return same(cookie, accessToken(inviteCode())) || (!!password() && same(cookie, accessToken(password())));
}

export function cleanName(raw: unknown): string {
  // one way of writing each letter, and nothing invisible: "Owner" with a hidden character in it would look like "Owner"
  return String(raw ?? "").normalize("NFKC").replace(/[\p{Cc}\p{Cf}\u034f\u115f\u1160\u3164\uffa0\u2800\ufe00-\ufe0f]/gu, "").replace(/\s+/g, " ").trim().slice(0, 32).trim();
}

export function isHttps(req: Request) {
  return (process.env.PUBLIC_URL ?? "").startsWith("https:") || req.headers.get("x-forwarded-proto") === "https"
    || new URL(req.url).protocol === "https:";
}

/** Who is asking: their name if they are let in (and have a name), else empty.
 *  Signed into an account: that account's name (and they count as let in). A guest whose typed name
 *  now belongs to an account has to pick another (taken). */
export type Viewer = { ok: boolean; name: string; account: Account | null; taken: string;
  /** In on a guest pass: one private room only (see lib/guests.ts). */ guest: GuestRef | null;
  /** Had a guest pass on this device that has ended or was removed. */ guestGone?: boolean;
  /** This browser is signed into an account the site owner blocked: not let in, whatever else it has. */ blocked?: boolean };
export async function viewer(): Promise<Viewer> {
  const c = await cookies();
  const account = sessionAccount(c.get(SESSION_COOKIE)?.value);
  if (account) return { ok: true, name: account.name, account, taken: "", guest: null };
  if (sessionBlocked(c.get(SESSION_COOKIE)?.value)) return { ok: false, name: "", account: null, taken: "", guest: null, blocked: true };
  const ok = hasAccess(c.get(ACCESS_COOKIE)?.value);
  if (!ok && c.get(GUEST_COOKIE)) {
    const g = guestOf(c.get(GUEST_COOKIE)?.value);
    if (g) return { ok: true, name: g.name, account: null, taken: "", guest: { id: g.id, channel: g.channel } };
    return { ok: false, name: "", account: null, taken: "", guest: null, guestGone: true };
  }
  const name = ok ? cleanName(decodeURIComponent(c.get(NAME_COOKIE)?.value ?? "")) : "";
  if (name && (accountByName(name) || nameRetired(name) || nameHasPass(name))) return { ok, name: "", account: null, taken: name, guest: null };
  return { ok, name, account: null, taken: "", guest: null };
}
export const whoOf = (v: Viewer): Who => ({ name: v.name, account: v.account, guest: v.guest });

/** For API routes: the viewer's name, or a 401 Response to return. Guests (one room only) are refused unless `guests`. */
export async function requireViewer(opts: { guests?: boolean } = {}): Promise<string | Response> {
  const v = await viewer();
  if (!v.ok) return new Response("Sign in first.", { status: 401 });
  if (v.guest && !opts.guests) return new Response("Guests can only use their own room.", { status: 403 });
  if (!v.name) return new Response("Pick a name first.", { status: 401 });
  return v.name;
}

// Channels: public ones are for everyone past the password; private ones only for their owner and members
// (accounts), and the site owner, who can read along openly (members are told) to keep things within the
// house rules. The site's own channels (no owner account) are run by the site owner.
export const siteOwnerId = () => Number(process.env.SITE_OWNER_ID || 1);   // the first account made
export const isSiteOwner = (a: Account | null | undefined) => !!a && a.id === siteOwnerId();
export const MAX_OWN_CHANNELS = 5;

export type Who = { name: string; account: Account | null; guest: GuestRef | null };
/** In it: its owner or a member (private), or anyone (public). A guest: only the room of their pass. */
export function isIn(c: ChannelRow, who: Who) {
  if (who.guest) return c.id === who.guest.channel && c.kind === "private";
  if (c.kind === "public") return true;
  const a = who.account;
  return !!a && (c.owner === a.id || isMember(c.id, a.id) || (c.owner === null && isSiteOwner(a)));
}
/** May see and open it: in it, or the site owner reading along. */
export const canOpen = (c: ChannelRow, who: Who) => isIn(c, who) || isSiteOwner(who.account);
/** May rename it, change its look and rules, people and invite link, or delete it. */
export function canManage(c: ChannelRow, who: Who) {
  const a = who.account;
  return !!a && (c.owner === null ? isSiteOwner(a) : c.owner === a.id);
}
export const canAddPeople = (c: ChannelRow, who: Who) => canManage(c, who) || (c.membersAdd && isIn(c, who) && !!who.account);

/** Every channel this person may see, as their page sees it. */
export async function channelsFor(): Promise<Channel[]> {
  const v = await viewer();
  const who = whoOf(v);
  const mine = new Map(v.account ? memberships(v.account.id).map((m) => [m.channel, m]) : []);
  return listChannels().filter((c) => canOpen(c, who)).map((c) => {
    const m = mine.get(c.id), inIt = isIn(c, who);
    return { id: c.id, name: c.name, kind: c.kind, house: c.owner === null, owner: c.owner === null ? null : accountById(c.owner)?.name ?? null,
      access: true, mine: canManage(c, who), member: c.kind === "private" && inIt, members: c.kind === "private" ? membersOf(c.id).length + (c.owner === null ? 0 : 1) : 0,
      watching: !inIt, canAdd: canAddPeople(c, who), invitedBy: m && m.seen === null ? (m.by ? accountById(m.by)?.name ?? null : null) : null,
      creator: c.creator, icon: c.icon, color: c.color, allow: c.allow };
  });
}

/** For changing a channel: a Response to return, or null if this person may. */
export function onlyManager(ch: ChannelRow, who: Who, what: string) {
  if (canManage(ch, who)) return null;
  return new Response(`Only ${ch.owner === null ? "the site owner" : accountById(ch.owner)?.name ?? "its owner"} can ${what} #${ch.name}.`, { status: 403 });
}

/** For API routes about one channel: the viewer, the channel and who they are, or a Response to return.
 *  A private channel someone isn't in doesn't exist for them; `take part` (write, talk, react) needs being in it. */
export async function requireChannel(id: number, opts: { takePart?: boolean } = {}) {
  const v = await viewer();
  if (!v.ok) return new Response("Sign in first.", { status: 401 });
  if (!v.name) return new Response("Pick a name first.", { status: 401 });
  const ch = getChannel(id), who = whoOf(v);
  if (!ch || !canOpen(ch, who)) return new Response("No such channel.", { status: 404 });
  if (opts.takePart && !isIn(ch, who)) return new Response("You're reading along here: only its members can write or talk.", { status: 403 });
  return { me: v.name, ch, who };
}

export const channelCookieOptions = (req: Request) => ({ httpOnly: true, sameSite: "lax" as const, secure: isHttps(req), maxAge: YEAR, path: "/" });
