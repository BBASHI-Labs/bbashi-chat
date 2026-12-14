import { NextResponse } from "next/server";
import { isSiteOwner, viewer } from "@/lib/access";
import { newerVersion } from "@/lib/update";

// Is a newer version of the software out? Only for the site owner (lib/update.ts).
export async function GET() {
  const v = await viewer();
  if (!v.ok || !isSiteOwner(v.account)) return new Response("Only the site owner.", { status: 403 });
  return NextResponse.json({ update: await newerVersion() });
}
