import { db } from "@/lib/db";
import { voiceUp } from "@/lib/livekit";

export const dynamic = "force-dynamic";

// For the uptime checker (Uptime Kuma on monitor): open, no password, says nothing private. "ok" only when the
// app, its database and the call server all answer; otherwise 503 and which part is down.
export async function GET() {
  let data = false;
  try { data = !!db().prepare("SELECT 1 AS one").get(); } catch {}
  const voice = await voiceUp();
  const ok = data && voice;
  return Response.json({ status: ok ? "ok" : "down", app: true, data, voice }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
