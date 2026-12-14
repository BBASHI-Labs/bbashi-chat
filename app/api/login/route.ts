import { NextResponse } from "next/server";
import { ACCESS_COOKIE, NAME_COOKIE, YEAR, accessToken, cleanName, isHttps, password, passwordMatches } from "@/lib/access";
import { WAIT, forget, from, loginTry, smallJson } from "@/lib/limit";

// The front door: the password (the name is asked next, on its own screen). Wrong passwords are slowed down per address
// (5 tries, then one try a minute), so guessing it is hopeless.

export async function POST(req: Request) {
  if (!password()) return new Response("Sign-in by password is off.", { status: 404 });
  const body = await smallJson(req);
  if (!loginTry(req)) return new Response(WAIT, { status: 429 });
  const name = cleanName(body.name);
  if (!passwordMatches(String(body.password ?? ""))) return new Response("That password isn't right.", { status: 401 });
  forget("login:" + from(req));
  const res = NextResponse.json({ name });
  const secure = isHttps(req);
  res.cookies.set(ACCESS_COOKIE, accessToken(password()), { httpOnly: true, sameSite: "lax", secure, maxAge: YEAR, path: "/" });
  if (name) res.cookies.set(NAME_COOKIE, encodeURIComponent(name), { sameSite: "lax", secure, maxAge: YEAR, path: "/" });
  return res;
}
