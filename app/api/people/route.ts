import { NextResponse } from "next/server";
import { viewer } from "@/lib/access";
import { accountNames } from "@/lib/accounts";

// Names of everyone with an account (for adding people to a private channel). Only for people past the password.
export async function GET() {
  const v = await viewer();
  if (!v.ok || !v.name) return new Response("Sign in first.", { status: 401 });
  if (v.guest) return NextResponse.json([]);   // guests don't get to see who else is on the site
  return NextResponse.json(accountNames().map((a) => a.name));
}
