import { NextResponse } from "next/server";
import { canOpen, viewer, whoOf } from "@/lib/access";
import { getChannel, getRecording } from "@/lib/db";
import { transcriptOf } from "@/lib/recorder";

// A recording's transcript, for whoever may open its channel. ?text = as a plain text file to download.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const v = await viewer();
  if (!v.ok) return new Response("Sign in first.", { status: 401 });
  const r = getRecording(Number((await ctx.params).id));
  const ch = r && getChannel(r.channel);
  if (!r || !ch || !canOpen(ch, whoOf(v))) return new Response("Not found.", { status: 404 });
  const lines = transcriptOf(r.id) ?? [];
  if (!transcriptOf(r.id) && !new URL(req.url).searchParams.has("text")) return NextResponse.json({ lines: null });
  if (new URL(req.url).searchParams.has("text")) {
    const at = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    const day = new Date(r.started).toISOString().slice(0, 16).replace("T", " ");
    const body = `#${ch.name} · recording ${day} UTC · started by ${r.by}\n\n` + lines.map((l) => `[${at(l.t)}] ${l.name}: ${l.text}`).join("\n") + "\n";
    return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`Transcript ${day.replace(":", "-")}.txt`)}` } });
  }
  return NextResponse.json({ lines }, { headers: { "Cache-Control": "private, no-store" } });
}
