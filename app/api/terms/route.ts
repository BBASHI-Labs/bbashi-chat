import { viewer } from "@/lib/access";
import { agreeTerms } from "@/lib/accounts";
import { TERMS_VERSION } from "@/lib/terms";

// "OK" on the terms bar: an account records the version it agreed to (guests keep it on their device).
export async function POST() {
  const v = await viewer();
  if (!v.ok) return new Response("Not allowed.", { status: 401 });
  if (v.account) agreeTerms(v.account.id, TERMS_VERSION);
  return Response.json({ ok: true, version: TERMS_VERSION });
}
