// Slows down guessing (passwords, codes) and sending (emails). Each thing to count is a bucket: so many tries at once,
// then one more every `every` ms. try1() looks and counts in one step, with nothing awaited in between: read the
// request's body first, or a thousand requests could all be let through before the first one is counted.
const buckets = new Map<string, { left: number; at: number }>();
const MIN = 60_000;

/** One try at `key`: true if it's allowed (and counted), false if it has to wait. */
export function try1(key: string, max = 5, every = MIN): boolean {
  const now = Date.now(), b = buckets.get(key);
  const left = Math.min(max, (b?.left ?? max) + (b ? (now - b.at) / every : 0));
  buckets.delete(key);   // put back at the end: the oldest go first when there are too many
  buckets.set(key, { left: left >= 1 ? left - 1 : left, at: now });
  while (buckets.size > 20_000) buckets.delete(buckets.keys().next().value!);
  return left >= 1;
}
export const forget = (key: string) => { buckets.delete(key); };
export const WAIT = "Too many tries. Wait a minute and try again.";

// Cloudflare's header counts only on a site that is reached through Cloudflare alone (BEHIND_CLOUDFLARE=1): anywhere
// else a visitor could send it themselves, with a new address for every guess. Caddy writes x-forwarded-for itself.
const clientIp = (req: Request) =>
  (process.env.BEHIND_CLOUDFLARE === "1" ? req.headers.get("cf-connecting-ip") : null) ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
/** Whose tries these are: the address, or for IPv6 its first half (one home or server has the whole rest to itself). */
export function from(req: Request): string {
  const ip = clientIp(req).toLowerCase();
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (v4) return v4[1];
  if (!ip.includes(":")) return ip.slice(0, 60);
  const [a, b] = ip.split("%")[0].split("::"), head = a ? a.split(":") : [], tail = b ? b.split(":") : [];
  const all = b === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}

/** A try at the site password, from this address. All addresses together have a limit too, so guessing from many doesn't help. */
export const loginTry = (req: Request) => try1("login:" + from(req)) && try1("login", 300, 12_000);
/** A try at an account's password. Signing in well clears only that account's count, not the address's (else someone
 *  could keep clearing it with an account of their own). */
export const accountTry = (req: Request, who: string) => try1(`account:${from(req)}:${who}`) && try1("account:" + from(req), 30);
/** Sending an email: limits per address asking, per person getting it, and for the whole site. */
export const mailTry = (req: Request, to: string) => try1("mail:" + from(req)) && try1("mailto:" + to, 4, 15 * MIN) && try1("mail", 100, MIN);

/** A request's JSON, for doors that strangers can reach: never reads more than `max` bytes into memory. */
export async function smallText(req: Request, max = 64 * 1024): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return null;
  const r = req.body?.getReader(), parts: Uint8Array[] = [];
  let n = 0;
  if (r) for (;;) {
    const { value, done } = await r.read();
    if (done) break;
    n += value.length;
    if (n > max) { void r.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  return Buffer.concat(parts).toString("utf8");
}
export async function smallJson(req: Request): Promise<Record<string, unknown>> {
  try { const x = JSON.parse((await smallText(req)) ?? ""); return x && typeof x === "object" ? x : {}; } catch { return {}; }
}
