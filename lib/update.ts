// "A new version is out", for the owner of a server that someone else runs. The server itself (not the owner's browser)
// asks GitHub for the project's latest release, at most once a day and only when the owner has the chat open. It sends
// nothing but the request. UPDATE_CHECK=off switches it off; a copy without a version number never asks.
import { PROJECT } from "./site";

export type Update = { version: string; url: string };
type State = { at: number; latest: Update | null; asking: Promise<void> | null };
const g = globalThis as unknown as { __lvcUpdate?: State };
const DAY = 24 * 3600_000, HOUR = 3600_000;

/** "v1.175", "v1.175.2", "v1.175-3-gabc123" (three changes past v1.175) → its numbers; anything else → null. */
export function numbers(v: string): number[] | null {
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?(?:[-\s(]|$)/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}
export function isNewer(a: string, b: string) {
  const x = numbers(a), y = numbers(b);
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

async function ask(s: State) {
  try {
    const r = await fetch(process.env.UPDATE_URL || `https://api.github.com/repos/${PROJECT.repo}/releases/latest`,
      { headers: { Accept: "application/vnd.github+json", "User-Agent": "bbashi-chat" }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json() as { tag_name?: unknown; html_url?: unknown }, page = `https://github.com/${PROJECT.repo}/`;
    const version = String(j.tag_name ?? ""), url = String(j.html_url ?? "");
    s.latest = numbers(version) && version.length < 40 ? { version, url: url.startsWith(page) ? url : `${page}releases` } : null;
    s.at = Date.now();
  } catch { s.at = Date.now() - DAY + HOUR; }   // not reachable: again in an hour
}

/** The newer version, or null (none, switched off, or it couldn't be found out). */
export async function newerVersion(): Promise<Update | null> {
  const mine = process.env.APP_VERSION ?? "";
  if (/^(off|0|no|false)$/i.test(process.env.UPDATE_CHECK ?? "") || !numbers(mine)) return null;
  const s = (g.__lvcUpdate ??= { at: 0, latest: null, asking: null });
  if (Date.now() - s.at > DAY) await (s.asking ??= ask(s).finally(() => { s.asking = null; }));
  return s.latest && isNewer(s.latest.version, mine) ? s.latest : null;
}
