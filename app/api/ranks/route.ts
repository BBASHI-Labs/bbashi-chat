import { NextResponse } from "next/server";
import { requireViewer } from "@/lib/access";
import { allRanks } from "@/lib/accounts";

// Everyone's rank by name (0 = New face … 5 = Landlord), for the little bars by names. Guests aren't listed.
export async function GET() {
  const me = await requireViewer();
  if (me instanceof Response) return me;
  return NextResponse.json(allRanks());
}
