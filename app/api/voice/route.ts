import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { requireChannel, requireViewer } from "@/lib/access";
import { refreshPresence } from "@/lib/events";
import { joinToken, publicUrl } from "@/lib/livekit";
import { recordingIn } from "@/lib/recorder";

// A ticket into a channel's voice room. Each join gets its own identity, so two people (or two
// devices) with the same name don't kick each other out.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const id = Number(body.channelId);
  const ok = await requireChannel(id, { takePart: true });
  if (ok instanceof Response) return ok;
  const me = ok.me;
  if (!ok.ch.allow.voice) return new Response("Voice is off in this channel.", { status: 403 });
  // Being recorded: nobody goes in without having said yes to it (the page asks, then sends the recording's id).
  const rec = recordingIn(id);
  if (rec && Number(body.recording) !== rec.id) return NextResponse.json({ recording: rec }, { status: 409 });
  const identity = `${me}#${randomBytes(3).toString("hex")}`;
  setTimeout(refreshPresence, 1500);
  return NextResponse.json({ url: publicUrl(), token: await joinToken(id, me, identity, ok.ch.allow) });
}

// A page joined, left, muted or started sharing: read who is where from LiveKit now, not at the next poll.
export async function PATCH() {
  const me = await requireViewer({ guests: true });
  if (me instanceof Response) return me;
  await refreshPresence();
  return new Response(null, { status: 204 });
}
