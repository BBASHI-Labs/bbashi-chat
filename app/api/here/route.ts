import { whoOf, canOpen, viewer } from "@/lib/access";
import { getChannel } from "@/lib/db";
import { dropViewer, hasViewer, setViewer } from "@/lib/events";

// The page switched channel: move this person's "here" to it. { alive: true } every 25 s: still here. { gone: true } (sent as the page closes or
// reloads): drop it at once, so a reload doesn't leave you showing in two places until the stream times out.
export async function POST(req: Request) {
  const v = await viewer();
  if (!v.ok || !v.name) return new Response("Sign in first.", { status: 401 });
  const me = v.name;
  const b = await req.json().catch(() => ({}));
  const client = String(b.client ?? "").slice(0, 40);
  if (!client) return new Response(null, { status: 204 });
  if (b.gone) { dropViewer(client); return new Response(null, { status: 204 }); }
  if (!hasViewer(client) && !b.alive) return new Response(null, { status: 204 });
  const ch = getChannel(Number(b.channel) || 0);
  setViewer(client, me, ch && canOpen(ch, whoOf(v)) ? ch.id : null);   // never "reading" a channel they can't see
  return new Response(null, { status: 204 });
}
