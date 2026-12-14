import { requireViewer, viewer } from "@/lib/access";
import { addEmoji, deleteEmoji, getEmoji, listEmoji } from "@/lib/db";
import { EMOJI_NAME } from "@/lib/emoji";
import { publish } from "@/lib/events";

// Our own emoji and stickers. GET: the list; GET ?name=…: the picture (cached for good, the page adds ?v=).
// POST ?name=…&kind=emoji|sticker with the picture as the body (PNG/WebP/GIF, may be animated). DELETE ?name=…: the uploader only.
const TYPES = ["image/png", "image/webp", "image/gif", "image/jpeg"];
const MAX = 512 * 1024;

export async function GET(req: Request) {
  if (!(await viewer()).ok) return new Response("Sign in first.", { status: 401 });
  const name = new URL(req.url).searchParams.get("name");
  if (name === null) return Response.json(listEmoji());
  const e = getEmoji(name);
  if (!e) return new Response("No such emoji.", { status: 404 });
  return new Response(Buffer.from(e.data), { headers: { "content-type": e.type, "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}

export async function POST(req: Request) {
  const me = await requireViewer();
  if (me instanceof Response) return me;
  const q = new URL(req.url).searchParams, name = (q.get("name") ?? "").toLowerCase(), kind = q.get("kind") === "sticker" ? "sticker" : "emoji";
  if (!EMOJI_NAME.test(name)) return new Response("Names are 2–24 letters, numbers or _.", { status: 400 });
  if (getEmoji(name)) return new Response(`:${name}: is taken.`, { status: 409 });
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!TYPES.includes(type)) return new Response("That isn't a picture.", { status: 415 });
  const data = new Uint8Array(await req.arrayBuffer());
  if (!data.length || data.length > MAX) return new Response("Too big: keep it under 512 KB.", { status: 413 });
  addEmoji(name, kind, type, data, me);
  publish({ type: "emoji" });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const me = await requireViewer();
  if (me instanceof Response) return me;
  const name = new URL(req.url).searchParams.get("name") ?? "", e = getEmoji(name);
  if (!e) return Response.json({ ok: true });
  if (e.by !== me) return new Response("Only the one who added it can remove it.", { status: 403 });
  deleteEmoji(name);
  publish({ type: "emoji" });
  return Response.json({ ok: true });
}
