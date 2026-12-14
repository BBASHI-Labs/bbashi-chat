import { NextResponse } from "next/server";
import { siteOwnerId } from "@/lib/access";
import { adminGate, notAdmin, overview, people } from "@/lib/admin";

export const dynamic = "force-dynamic";

// The admin site's numbers: the overview and everyone with an account. Only through the admin address.
export async function GET() {
  if (!(await adminGate())) return notAdmin();
  return NextResponse.json({ overview: overview(), people: people(siteOwnerId()) });
}
