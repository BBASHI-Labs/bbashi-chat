import { NextResponse } from "next/server";
import { inviteCode, requireChannel, requireViewer } from "@/lib/access";

export const dynamic = "force-dynamic";

// The invite link to hand a friend: /join/<code>, opening ?channel=<id> for them (a public one; private
// channels have their own invite links, see /api/channels/[id]/people).
// Returned as a path; the page puts its own address in front.
export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("channel")) || 0;
  if (!id) {
    const me = await requireViewer();
    if (me instanceof Response) return me;
    return NextResponse.json({ path: `/join/${inviteCode()}` });
  }
  const ok = await requireChannel(id);
  if (ok instanceof Response) return ok;
  const q = new URLSearchParams(ok.ch.kind === "public" ? { c: String(id) } : {});
  return NextResponse.json({ path: `/join/${inviteCode()}${q.size ? "?" + q : ""}` });
}
