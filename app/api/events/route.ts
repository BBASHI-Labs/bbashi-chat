import { canOpen, isSiteOwner, viewer, whoOf } from "@/lib/access";
import { passLive } from "@/lib/guests";
import { SESSION_COOKIE, sessionLive } from "@/lib/accounts";
import { cookies } from "next/headers";
import { getChannel } from "@/lib/db";
import { currentPresence, currentViewers, dropViewer, setViewer, subscribe, type LiveEvent } from "@/lib/events";
import { recordingsNow, startSweep } from "@/lib/recorder";

export const dynamic = "force-dynamic";

// The live stream for one open page. ?client=<random id per page>&channel=<open channel> also marks
// that person as "here" in that channel until the page closes (the stream ends).
export async function GET(req: Request) {
  const v = await viewer();
  if (!v.ok || !v.name) return new Response("Sign in first.", { status: 401 });
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const me = v.name, who = whoOf(v), owner = isSiteOwner(v.account);
  // Private channels exist only for the people in them (and the site owner): checked on every event, so being
  // added or removed takes effect at once.
  const sees = (id: number) => { const ch = getChannel(id); return !!ch && canOpen(ch, who); };
  const only = <T,>(m: Record<number, T>) => Object.fromEntries(Object.entries(m).filter(([id]) => sees(Number(id)))) as Record<number, T>;
  const q = new URL(req.url).searchParams;
  const client = (q.get("client") ?? "").slice(0, 40);
  const channel = Number(q.get("channel")) || null;
  const enc = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    start(c) {
      const send = (e: LiveEvent) => { try { c.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`)); } catch { stop(); } };
      send({ type: "hello", version: process.env.APP_VERSION || "dev" });   // pages on an older version reload (see App)
      send({ type: "presence", presence: only(currentPresence()) });
      if (client) setViewer(client, me, channel && sees(channel) ? channel : null);
      send({ type: "viewers", viewers: only(currentViewers()) });
      send({ type: "recording", recording: only(recordingsNow()) });
      startSweep();   // once per server start: finish interrupted recordings, delete old ones hourly
      // A guest whose pass was removed or ran out, or an account that was blocked, removed or signed out on this device:
      // told once (the page reloads and says so), then cut off.
      const out = () => { if (v.guest ? passLive(v.guest.id) : !v.account || sessionLive(token)) return false; send({ type: "guest-out" }); stop(); try { c.close(); } catch {} return true; };
      const unsub = subscribe((e) => {
        if (out()) return;
        if (e.type === "message" || e.type === "message-update") { if (sees(e.message.channelId)) send(e); return; }
        if (e.type === "presence") return send({ type: "presence", presence: only(e.presence) });
        if (e.type === "viewers") return send({ type: "viewers", viewers: only(e.viewers) });
        if (e.type === "recording") return send({ type: "recording", recording: only(e.recording) });
        if (e.type === "reports") { if (owner) send(e); return; }
        if (e.type === "nudge") return;
        send(e);
      });
      const ping = setInterval(() => { if (out()) return; try { c.enqueue(enc.encode(": ping\n\n")); } catch { stop(); } }, 15000);   // also how soon a vanished page is noticed
      stop = () => { unsub(); clearInterval(ping); if (client) dropViewer(client); stop = () => {}; };
      req.signal.addEventListener("abort", () => { stop(); try { c.close(); } catch {} });
    },
    cancel() { stop(); },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}
