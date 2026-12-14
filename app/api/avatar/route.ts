import { requireViewer, viewer } from "@/lib/access";
import { accountById, accountNames } from "@/lib/accounts";
import { authorsIn, avatarVersions, deleteAvatar, getAvatar, getChannel, membersOf, setAvatar, setDrawn } from "@/lib/db";
import { publish } from "@/lib/events";
import { givenCode, readCode, writeCode } from "@/lib/faces";

// Profile pictures. GET ?name=… gives one photo (cached for good: the page adds ?v=<version>); GET with no name gives
// { name: a photo's version, or a drawn picture's code } for everyone. POST sets your own: the photo as the body, or
// { pick: code } for a drawn one (lib/faces.ts); DELETE goes back to the animal you're given.
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX = 300 * 1024;

/** The people a guest of one room can know about; null: everyone. */
function known(guest: { channel: number } | null): Set<string> | null {
  if (!guest) return null;
  const ch = getChannel(guest.channel), ids = [...membersOf(guest.channel).map((m) => m.account), ...(ch?.owner ? [ch.owner] : [])];
  return new Set([...authorsIn(guest.channel), ...ids.map((id) => accountById(id)?.name ?? "")]);
}

export async function GET(req: Request) {
  const v = await viewer();
  if (!v.ok) return new Response("Sign in first.", { status: 401 });
  const name = new URL(req.url).searchParams.get("name"), only = known(v.guest);
  if (name === null) {
    const all = avatarVersions();
    // everyone with an account and no picture gets an animal, once, so it stays theirs
    let given = false;
    for (const a of accountNames()) if (all[a.name] === undefined) {
      setDrawn(a.name, all[a.name] = givenCode(a.name, Object.values(all).filter((x) => typeof x === "string")), "auto"); given = true;
    }
    if (given) publish({ type: "avatars" });
    return Response.json(only ? Object.fromEntries(Object.entries(all).filter(([n]) => only.has(n))) : all);
  }
  const a = !only || only.has(name) ? getAvatar(name) : null;
  if (!a) return new Response("No picture.", { status: 404 });
  return new Response(Buffer.from(a.data), { headers: { "content-type": a.type, "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}

export async function POST(req: Request) {
  const me = await requireViewer();
  if (me instanceof Response) return me;
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (type === "application/json") {
    const look = readCode(String((await req.json().catch(() => null))?.pick ?? ""));
    if (!look) return new Response("There's no such picture.", { status: 400 });
    setDrawn(me, writeCode(look), "pick");
    publish({ type: "avatars" });
    return Response.json({ name: me });
  }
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
