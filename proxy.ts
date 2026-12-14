import { NextResponse, type NextRequest } from "next/server";
import { ownPage } from "@/lib/ownpage";

// Changes are only accepted from the chat's own pages: another website open in the same browser can't send them in
// your name. Browsers say where a request comes from (Sec-Fetch-Site; older ones Origin); a request without either
// isn't from a web page (a script, the server itself) and has no cookies that weren't given to it on purpose.
// Not here: LiveKit's signed webhook, Apple's way back from signing in (both come from elsewhere and prove
// themselves), and uploads, which check it themselves (this layer would hold the file in memory).
export const config = { matcher: ["/api/((?!livekit$|account/oauth/|channels/[^/]+/upload$).*)"] };

export default function proxy(req: NextRequest) {
  if (Number(req.headers.get("content-length") ?? 0) > 3 * 1024 * 1024) return new NextResponse("Too big.", { status: 413 });   // only uploads are, and they don't pass here
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || ownPage(req)) return NextResponse.next();
  return new NextResponse("Only from the chat itself.", { status: 403 });
}
