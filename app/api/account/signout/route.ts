import { NextResponse } from "next/server";
import { signOut } from "@/lib/auth";

export async function POST() { return signOut(NextResponse.json({ ok: true })); }
