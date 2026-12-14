import { NextResponse } from "next/server";
import { requireChannel } from "@/lib/access";
import { mayBeInCall } from "@/lib/callguard";
import { callId, voicePresence } from "@/lib/livekit";
import { recordingIn, startRecording, stopRecording } from "@/lib/recorder";

// Recording a private channel's call (voices only): { on: true } starts it (you must be in the call), { on: false } stops it.
// Anyone in the channel may start one; only whoever started it may stop it (it stops by itself when they leave); everyone in the call sees it, and people joining are asked first (/api/voice).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const ok = await requireChannel(Number((await ctx.params).id), { takePart: true });
  if (ok instanceof Response) return ok;
  if (ok.who.guest) return new Response("Guests can't record. Ask someone from the room.", { status: 403 });
  if (ok.ch.kind !== "private") return new Response("Only private channels can be recorded.", { status: 403 });
  const on = !!(await req.json().catch(() => ({}))).on;
  if (!on) {
    const now = recordingIn(ok.ch.id);
    if (now && now.by !== ok.me) return new Response(`Only ${now.by} can stop this recording. It stops and saves by itself when they leave the call.`, { status: 403 });
    await stopRecording(ok.ch.id); return NextResponse.json({ recording: null });
  }
  const inCall = (await voicePresence(mayBeInCall).catch(() => ({} as Awaited<ReturnType<typeof voicePresence>>)))[ok.ch.id] ?? [];
  if (!inCall.some((p) => p.id.startsWith(callId(ok.who) + "#"))) return new Response("Join the call first.", { status: 409 });
  try { return NextResponse.json({ recording: recordingIn(ok.ch.id) ?? await startRecording(ok.ch.id, ok.me) }); }
  catch (e) { return new Response((e as Error).message, { status: 500 }); }
}
