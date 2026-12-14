import { NextResponse } from "next/server";
import { viewer } from "@/lib/access";
import { siteOrigin } from "@/lib/auth";

// Asked by the proxy (Caddy forward_auth) before it hands out a download: let in (site password,
// invite or account) -> 204 and the file goes out; anyone else is sent to the password page.
export async function GET(req: Request) {
  if ((await viewer()).ok) return new Response(null, { status: 204 });
  return NextResponse.redirect(new URL("/", siteOrigin(req)), 302);
}
