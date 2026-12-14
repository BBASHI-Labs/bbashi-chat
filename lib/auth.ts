// Shared bits of signing in: the session cookie, the site's own address (passkeys are tied to it),
// short-lived state kept in memory (passkey challenges, Discord/Google/... round trips, half-made
// accounts), and the email links (kept in the database so a deploy doesn't break one in flight).
import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NAME_COOKIE, isHttps, viewer } from "./access";
import { SESSION_COOKIE, SESSION_DAYS, isBlockedId, markDay, newSession, endSession, type Account } from "./accounts";
import { db } from "./db";
import { publish } from "./events";

/** The address people use (passkeys are bound to its host name). */
export function siteOrigin(req: Request): string {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return `${proto}://${host}`;
}
export const rpID = (req: Request) => new URL(siteOrigin(req)).hostname;

/** Sign this response's browser in to the account. */
export function signIn(res: NextResponse, req: Request, a: Account) {
  if (isBlockedId(a.id)) return res.status >= 300 && res.status < 400
    ? NextResponse.redirect(new URL("/?blocked=1", siteOrigin(req)), 303)
    : new NextResponse("This account was blocked by the site owner.", { status: 403 });
  res.cookies.set(SESSION_COOKIE, newSession(a.id), { httpOnly: true, sameSite: "lax", secure: isHttps(req), maxAge: SESSION_DAYS * 86400, path: "/" });
  res.cookies.set(NAME_COOKIE, "", { maxAge: 0, path: "/" });   // the account's name wins
  markDay(a.id);
  publish({ type: "ranks" });
  return res;
}
export async function signOut(res: NextResponse) {
  const t = (await cookies()).get(SESSION_COOKIE)?.value;
  if (t) endSession(t);
  res.cookies.set(SESSION_COOKIE, "", { maxAge: 0, path: "/" });
  return res;
}

/** Is this browser let in (site password or invite) — needed to MAKE an account, not to sign in to one. */
export async function letIn(): Promise<boolean> {
  const v = await viewer();
  return v.ok && !v.guest;   // a guest pass is never a way past the site password
}

/** A half-made account (signed in with Discord/Google/... but no name picked yet). */
export const PENDING_COOKIE = "lvc_pending";

/** Ties a trip to Discord/Google/... to the browser that started it (a hash of the state). */
export const TRIP_COOKIE = "lvc_trip";
export const tripOf = (state: string) => sha("trip:" + state);

// Short-lived state in memory, by a random key.
type Entry = { at: number; v: unknown };
const g = globalThis as unknown as { __lvcPending?: Map<string, Entry> };
const pending = (g.__lvcPending ??= new Map());
export function hold(v: unknown, key = randomBytes(18).toString("base64url")): string {
  const now = Date.now();
  for (const [k, e] of pending) if (now - e.at > 15 * 60_000) pending.delete(k);
  pending.set(key, { at: now, v });
  return key;
}
export function take<T>(key: string | undefined | null, keep = false): T | null {
  if (!key) return null;
  const e = pending.get(key);
  if (!e || Date.now() - e.at > 15 * 60_000) { pending.delete(key); return null; }
  if (!keep) pending.delete(key);
  return e.v as T;
}

// Email links: one use, 15 minutes. Only the hash is stored.
export type EmailPurpose = "signin" | "signup" | "verify" | "reset";
function tokens() {
  const x = db();
  x.exec("CREATE TABLE IF NOT EXISTS email_tokens (hash TEXT PRIMARY KEY, email TEXT NOT NULL, purpose TEXT NOT NULL, name TEXT, account INTEGER, expires INTEGER NOT NULL)");
  return x;
}
const sha = (s: string) => createHash("sha256").update(s).digest("base64url");
export function emailToken(email: string, purpose: EmailPurpose, extra: { name?: string; account?: number } = {}): string {
  const t = randomBytes(24).toString("base64url");
  const x = tokens();
  x.prepare("DELETE FROM email_tokens WHERE expires < ?").run(Date.now());
  x.prepare("INSERT INTO email_tokens (hash, email, purpose, name, account, expires) VALUES (?, ?, ?, ?, ?, ?)")
    .run(sha(t), email.toLowerCase(), purpose, extra.name ?? null, extra.account ?? null, Date.now() + 15 * 60_000);
  return t;
}
export function useEmailToken(t: string, peek = false): { email: string; purpose: EmailPurpose; name: string | null; account: number | null } | null {
  const x = tokens();
  const r = x.prepare("SELECT email, purpose, name, account, expires FROM email_tokens WHERE hash = ?").get(sha(t)) as
    { email: string; purpose: EmailPurpose; name: string | null; account: number | null; expires: number } | undefined;
  if (!r) return null;
  if (!peek) x.prepare("DELETE FROM email_tokens WHERE hash = ?").run(sha(t));
  return r.expires < Date.now() ? null : r;
}
export const validEmail = (e: string) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);
