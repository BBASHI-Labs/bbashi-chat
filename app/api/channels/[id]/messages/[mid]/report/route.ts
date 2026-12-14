import { requireChannel } from "@/lib/access";
import { addReport, getMessage } from "@/lib/db";
import { publish } from "@/lib/events";

// Report a message to the site owner: POST { reason? }. Anyone who can see the message may.
export async function POST(req: Request, ctx: { params: Promise<{ id: string; mid: string }> }) {
  const p = await ctx.params;
  const ok = await requireChannel(Number(p.id));
  if (ok instanceof Response) return ok;
  const m = getMessage(Number(p.mid));
  if (!m || m.channelId !== ok.ch.id || m.deleted) return new Response("No such message.", { status: 404 });
  const reason = String((await req.json().catch(() => ({}))).reason ?? "").trim().slice(0, 300) || null;
  addReport(m.id, ok.ch.id, ok.me, reason);
  publish({ type: "reports" });
  return new Response(null, { status: 204 });
}
