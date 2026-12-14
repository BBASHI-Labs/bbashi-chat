import { requireViewer, viewer } from "@/lib/access";
import { avatarVersions, deleteAvatar, getAvatar, setAvatar } from "@/lib/db";
import { publish } from "@/lib/events";

// Profile pictures. GET ?name=… gives one picture (cached for good: the page adds ?v=<version>);
// GET with no name gives { name: version } for everyone who has one. POST (the image as the body)
// sets your own, DELETE removes it.
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX = 300 * 1024;

export async function GET(req: Request) {
  if (!(await viewer()).ok) return new Response("Sign in first.", { status: 401 });
  const name = new URL(req.url).searchParams.get("name");
  if (name === null) return Response.json(avatarVersions());
  const a = getAvatar(name);
  if (!a) return new Response("No picture.", { status: 404 });
  return new Response(Buffer.from(a.data), { headers: { "content-type": a.type, "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}

export async function POST(req: Request) {
  const me = await requireViewer();
  if (me instanceof Response) return me;
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!TYPES.includes(type)) return new Response("That isn't a picture.", { status: 415 });
  const data = new Uint8Array(await req.arrayBuffer());
  if (!data.length || data.length > MAX) return new Response("That picture is too big.", { status: 413 });
  const v = setAvatar(me, type, data);
  publish({ type: "avatars" });
  return Response.json({ name: me, v });
}

export async function DELETE() {
  const me = await requireViewer();
  if (me instanceof Response) return me;
  deleteAvatar(me);
  publish({ type: "avatars" });
  return Response.json({ ok: true });
}
