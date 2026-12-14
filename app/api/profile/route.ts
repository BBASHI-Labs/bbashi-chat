import { NextResponse } from "next/server";
import { requireViewer } from "@/lib/access";
import { accountByName, statsOf } from "@/lib/accounts";

// Someone's card: their rank and a few numbers. Guests have no card ({ guest: true }).
export async function GET(req: Request) {
  const me = await requireViewer();
  if (me instanceof Response) return me;
  const a = accountByName(new URL(req.url).searchParams.get("name") ?? "");
  if (!a) return NextResponse.json({ guest: true });
  const s = statsOf(a.id)!;
  return NextResponse.json({ name: a.name, voiceS: s.voiceS, longestS: s.longestS, messages: s.messages, days: s.days, since: s.since,
    rank: s.rank, rankName: s.rankName, next: s.next, progress: s.progress });
}
