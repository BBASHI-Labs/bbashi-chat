import { isSiteOwner, viewer } from "@/lib/access";
import { publish } from "@/lib/events";
import { site } from "@/lib/site";
import { ACCENT_IDS, saveLook, sitePic, type Pic } from "@/lib/sitelook";

// The site's own look. GET ?what=logo|icon: the pictures, open to everyone (they're on the way in, and the browser tab).
// POST, the site owner only: { name, welcome, accent, people, logo } where logo is left out (keep), null (the standard one) or
// { logo, icon, ink }: pictures the page has already drawn small, as PNG or WebP data addresses. Never an SVG: it could carry scripts.
const MAX = 600 * 1024;
const line = (v: unknown, max: number) => String(v ?? "").replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);

function pic(v: unknown): Pic | null {
  const m = /^data:(image\/(?:png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(typeof v === "string" && v.length < MAX * 1.4 ? v : "");
  if (!m) return null;
  const data = new Uint8Array(Buffer.from(m[2], "base64"));
  const real = m[1] === "image/png" ? data[0] === 0x89 && data[1] === 0x50 : data[0] === 0x52 && data[8] === 0x57;   // it says PNG / WEBP inside too
  return real && data.length <= MAX ? { type: m[1], data } : null;
}

export async function GET(req: Request) {
  const p = sitePic(new URL(req.url).searchParams.get("what") === "icon" ? "icon" : "logo");
  if (!p) return new Response("No picture.", { status: 404 });
  return new Response(Buffer.from(p.data), { headers: { "content-type": p.type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}

export async function POST(req: Request) {
  const v = await viewer();
  if (!v.ok || !isSiteOwner(v.account)) return new Response("Only the site owner.", { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return new Response("That didn't arrive in one piece. Try again.", { status: 400 });
  const accent = ACCENT_IDS.includes(b.accent) ? b.accent as string : "";
  let pics: Parameters<typeof saveLook>[1];
  if (b.logo === null) pics = null;
  else if (b.logo !== undefined) {
    const logo = pic(b.logo?.logo), icon = pic(b.logo?.icon);
    if (!logo || !icon) return new Response("That picture can't be used. Try another one.", { status: 400 });
    pics = { logo, icon, ink: b.logo.ink === true };
  }
  saveLook({ name: line(b.name, 40), welcome: line(b.welcome, 120), accent,
    people: b.people === "initials" || b.people === "animals" ? b.people : site().people }, pics);
  publish({ type: "site", site: site() });   // every open page changes straight away
  return Response.json(site());
}
