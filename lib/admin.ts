// The admin site (its own address behind Cloudflare Access, which adds a secret header in Caddy; see
// deploy/Caddyfile): the gate, the numbers for the overview, and the people list.
import { timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { accountsDb, statsOf } from "./accounts";
import { listChannels } from "./db";

/** Did this request come through the admin address? (Caddy sets X-Lvc-Admin there and strips it everywhere else.)
 *  On dev without ADMIN_GATE: yes, so it can be tried at /admin. */
export async function adminGate(): Promise<boolean> {
  const want = process.env.ADMIN_GATE ?? "";
  if (!want) return process.env.NODE_ENV !== "production";
  const got = (await headers()).get("x-lvc-admin") ?? "";
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
export const notAdmin = () => new Response("Not found.", { status: 404 });

const DAY = 86400_000, WEEK = 7 * DAY;
const zurich = (t: number) => new Date(new Date(t).toLocaleString("en-US", { timeZone: "Europe/Zurich" }));
/** Monday 00:00 (Zurich, near enough) of the week holding t. */
function weekStart(t: number) {
  const z = zurich(t); z.setHours(0, 0, 0, 0);
  return z.getTime() - ((z.getDay() + 6) % 7) * DAY;
}
const dayMs = (day: string) => new Date(day + "T12:00:00").getTime();

export type Overview = {
  accounts: number; newThisWeek: number; onThisWeek: number; guestsThisWeek: number;
  messagesThisWeek: number; messagesLastWeek: number; voiceThisWeekS: number; voiceAllS: number;
  weeks: { start: number; newAccounts: number; people: number; messages: number; voiceS: number }[];
  channels: { name: string; kind: string; messages: number }[]; hours: number[];
};

export function overview(): Overview {
  const d = accountsDb(), now = Date.now(), thisWeek = weekStart(now);
  const starts = Array.from({ length: 8 }, (_, i) => thisWeek - (7 - i) * WEEK);
  const idx = (t: number) => { const w = weekStart(t); return starts.indexOf(w); };
  const weeks = starts.map((start) => ({ start, newAccounts: 0, people: 0, messages: 0, voiceS: 0 }));
  const people = starts.map(() => new Set<string>());

  const accounts = d.prepare("SELECT id, name, created FROM accounts").all() as { id: number; name: string; created: number }[];
  const nameOf = new Map(accounts.map((a) => [a.id, a.name]));
  const accountNames = new Set(accounts.map((a) => a.name));
  for (const a of accounts) { const i = idx(a.created); if (i >= 0) weeks[i].newAccounts++; }
  for (const r of d.prepare("SELECT account, day FROM account_days WHERE day >= ?").all(new Date(starts[0]).toISOString().slice(0, 10)) as { account: number; day: string }[]) {
    const i = idx(dayMs(r.day)); if (i >= 0) people[i].add(nameOf.get(r.account) ?? String(r.account));
  }
  for (const r of d.prepare("SELECT day, seconds FROM voice_days WHERE day >= ?").all(new Date(starts[0]).toISOString().slice(0, 10)) as { day: string; seconds: number }[]) {
    const i = idx(dayMs(r.day)); if (i >= 0) weeks[i].voiceS += r.seconds;
  }
  const msgs = d.prepare("SELECT author, at, channel FROM messages WHERE at >= ? AND (deleted IS NULL OR deleted = 0)").all(starts[0]) as { author: string; at: number; channel: number }[];
  const guests = new Set<string>();
  const hours = Array(24).fill(0), perChannel = new Map<number, number>();
  for (const m of msgs) {
    const i = idx(m.at);
    if (i >= 0) { weeks[i].messages++; people[i].add(m.author); if (i === 7 && !accountNames.has(m.author)) guests.add(m.author); }
    if (now - m.at < 30 * DAY) { hours[zurich(m.at).getHours()]++; perChannel.set(m.channel, (perChannel.get(m.channel) ?? 0) + 1); }
  }
  weeks.forEach((w, i) => { w.people = people[i].size; });
  const channels = listChannels().map((c) => ({ name: c.name, kind: c.kind, messages: perChannel.get(c.id) ?? 0 }))
    .filter((c) => c.messages > 0).sort((a, b) => b.messages - a.messages).slice(0, 8);
  const voiceAll = (d.prepare("SELECT COALESCE(SUM(voice_s), 0) AS s FROM accounts").get() as { s: number }).s;
  return {
    accounts: accounts.length, newThisWeek: weeks[7].newAccounts, onThisWeek: [...people[7]].filter((n) => accountNames.has(n)).length,
    guestsThisWeek: guests.size, messagesThisWeek: weeks[7].messages, messagesLastWeek: weeks[6].messages,
    voiceThisWeekS: weeks[7].voiceS, voiceAllS: voiceAll, weeks, channels, hours,
  };
}

export type Person = { id: number; name: string; created: number; via: string | null; lastOn: number | null; rank: string; rankLevel: number;
  voiceS: number; messages: number; blocked: number | null; owner: boolean };
export function people(siteOwnerId: number): Person[] {
  const d = accountsDb();
  const rows = d.prepare(`SELECT a.id, a.name, a.created, a.via, a.blocked,
      (SELECT MAX(seen) FROM sessions s WHERE s.account = a.id) AS seen,
      (SELECT MAX(day) FROM account_days x WHERE x.account = a.id) AS day
    FROM accounts a ORDER BY a.created`).all() as { id: number; name: string; created: number; via: string | null; blocked: number | null; seen: number | null; day: string | null }[];
  return rows.map((r) => {
    const st = statsOf(r.id);
    const lastOn = Math.max(r.seen ?? 0, r.day ? dayMs(r.day) : 0) || null;
    return { id: r.id, name: r.name, created: r.created, via: r.via, lastOn, rank: st?.rankName ?? "", rankLevel: st?.rank ?? 0,
      voiceS: st?.voiceS ?? 0, messages: st?.messages ?? 0, blocked: r.blocked, owner: r.id === siteOwnerId };
  });
}
