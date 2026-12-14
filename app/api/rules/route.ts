import { houseRules } from "@/lib/pages";

export const dynamic = "force-dynamic";

// The house rules (lib/pages.ts), for the channel dialog.
export async function GET() {
  return Response.json(await houseRules(), { headers: { "cache-control": "public, max-age=300" } });
}
