// Slows down password guessing per address: 5 wrong tries, then one try a minute.
// One counter per door ("login", "channel"), so a typo at one doesn't lock the other.
const tries = new Map<string, { n: number; at: number }>();

// Cloudflare's header counts only on a site that is reached through Cloudflare alone (BEHIND_CLOUDFLARE=1): anywhere
// else a visitor could send it themselves, with a new address for every guess. Caddy writes x-forwarded-for itself.
export const clientIp = (req: Request) =>
  (process.env.BEHIND_CLOUDFLARE === "1" ? req.headers.get("cf-connecting-ip") : null) ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";

/** A message to send back if this address must wait, else null. */
export function tooMany(door: string, req: Request): string | null {
  const t = tries.get(door + ":" + clientIp(req));
  return t && t.n >= 5 && Date.now() - t.at < 60_000 ? "Too many tries. Wait a minute and try again." : null;
}
export function wrongTry(door: string, req: Request) {
  const k = door + ":" + clientIp(req), t = tries.get(k) ?? { n: 0, at: 0 };
  tries.set(k, { n: t.n + 1, at: Date.now() });
  if (tries.size > 10_000) tries.clear();
}
export const rightTry = (door: string, req: Request) => { tries.delete(door + ":" + clientIp(req)); };
