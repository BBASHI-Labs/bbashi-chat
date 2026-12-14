import { site } from "@/lib/site";
/** A failed request's message for people: the server's own words, or a plain line when the server
 *  (or Cloudflare in front of it) answered with an error page, e.g. for the seconds of an update. */
export async function errText(r: Response): Promise<string> {
  const t = (await r.text().catch(() => "")).trim();
  if (r.status >= 500 || /^</.test(t) || t.length > 300) return `Couldn't reach ${site().name} just now (maybe it's updating). Try again in a moment.`;
  return t || "Something went wrong.";
}
