// "Continue with Discord / Google / Microsoft / Apple": the standard OAuth round trip (with PKCE where
// the provider takes it). A button only shows once its app registration is in the environment:
//   DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET          discord.com/developers (scope: identify)
//   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET            console.cloud.google.com (OpenID: openid profile)
//   MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET      Azure > App registrations (any account type)
//   APPLE_CLIENT_ID (the Services ID) / APPLE_TEAM_ID / APPLE_KEY_ID / APPLE_PRIVATE_KEY (the .p8, \n for newlines)
// Redirect address to register with each: <site>/api/account/oauth/<provider>/callback
// We keep only the provider's id for you (to recognise you next time), your name suggestion and,
// if you have none yet, your picture.
import { createHash, createPrivateKey, randomBytes, sign } from "node:crypto";

export type Provider = "discord" | "google" | "microsoft" | "apple";
export type Profile = { subject: string; name: string; picture: string | null };

const env = (k: string) => process.env[k] ?? "";
const CONF: Record<Provider, { auth: string; token: string; scope: string; pkce: boolean; ready: () => boolean }> = {
  discord: { auth: "https://discord.com/oauth2/authorize", token: "https://discord.com/api/oauth2/token", scope: "identify", pkce: true,
    ready: () => !!(env("DISCORD_CLIENT_ID") && env("DISCORD_CLIENT_SECRET")) },
  google: { auth: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", scope: "openid profile", pkce: true,
    ready: () => !!(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET")) },
  microsoft: { auth: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scope: "openid profile", pkce: true, ready: () => !!(env("MICROSOFT_CLIENT_ID") && env("MICROSOFT_CLIENT_SECRET")) },
  apple: { auth: "https://appleid.apple.com/auth/authorize", token: "https://appleid.apple.com/auth/token", scope: "name", pkce: false,
    ready: () => !!(env("APPLE_CLIENT_ID") && env("APPLE_TEAM_ID") && env("APPLE_KEY_ID") && env("APPLE_PRIVATE_KEY")) },
};
export const ORDER: Provider[] = ["discord", "google", "apple", "microsoft"];
export const isProvider = (p: string): p is Provider => p in CONF;
export const providers = (): Provider[] => ORDER.filter((p) => CONF[p].ready());

const id = (p: Provider) => env(`${p.toUpperCase()}_CLIENT_ID`);
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** Apple's client secret is a short JWT signed with the team's key (ES256). */
function appleSecret(): string {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: "ES256", kid: env("APPLE_KEY_ID") }));
  const body = b64(JSON.stringify({ iss: env("APPLE_TEAM_ID"), iat: now, exp: now + 300, aud: "https://appleid.apple.com", sub: env("APPLE_CLIENT_ID") }));
  const key = createPrivateKey(env("APPLE_PRIVATE_KEY").replace(/\\n/g, "\n"));
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${b64(sig)}`;
}
const secret = (p: Provider) => (p === "apple" ? appleSecret() : env(`${p.toUpperCase()}_CLIENT_SECRET`));

export function authorizeUrl(p: Provider, redirect: string, state: string): { url: string; verifier: string } {
  const c = CONF[p], verifier = randomBytes(32).toString("base64url");
  const q = new URLSearchParams({ client_id: id(p), redirect_uri: redirect, response_type: "code", scope: c.scope, state });
  if (c.pkce) { q.set("code_challenge", b64(createHash("sha256").update(verifier).digest())); q.set("code_challenge_method", "S256"); }
  if (p === "apple") q.set("response_mode", "form_post");   // Apple sends the name only this way
  if (p === "google" || p === "microsoft") q.set("prompt", "select_account");
  return { url: `${c.auth}?${q}`, verifier };
}

// The id token comes straight from the provider's token endpoint over TLS, so it can be read as is.
const claims = (jwt: string) => JSON.parse(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString()) as Record<string, unknown>;

export async function finish(p: Provider, code: string, redirect: string, verifier: string, appleUser?: string): Promise<Profile> {
  const c = CONF[p];
  const form = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: id(p), client_secret: secret(p) });
  if (c.pkce) form.set("code_verifier", verifier);
  const r = await fetch(c.token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: form });
  if (!r.ok) throw new Error(`${p} said no (${r.status})`);
  const tok = (await r.json()) as { access_token?: string; id_token?: string };
  if (p === "discord") {
    const u = await fetch("https://discord.com/api/users/@me", { headers: { authorization: `Bearer ${tok.access_token}` } });
    if (!u.ok) throw new Error("Discord didn't say who you are");
    const d = (await u.json()) as { id: string; username: string; global_name?: string | null; avatar?: string | null };
    return { subject: d.id, name: d.global_name || d.username, picture: d.avatar ? `https://cdn.discordapp.com/avatars/${d.id}/${d.avatar}.png?size=256` : null };
  }
  if (!tok.id_token) throw new Error(`${p} didn't say who you are`);
  const x = claims(tok.id_token);
  const expectAud = id(p);
  if (x.aud !== expectAud && !(Array.isArray(x.aud) && x.aud.includes(expectAud))) throw new Error("That sign-in was meant for another app");
  let name = String(x.name ?? x.given_name ?? "");
  if (p === "apple" && appleUser) {
    try { const u = JSON.parse(appleUser) as { name?: { firstName?: string; lastName?: string } }; name = u.name?.firstName ?? ""; } catch {}
  }
  return { subject: String(x.sub), name, picture: p === "google" && typeof x.picture === "string" ? x.picture.replace(/=s\d+-c$/, "=s256-c") : null };
}

export const LABEL: Record<Provider, string> = { discord: "Discord", google: "Google", microsoft: "Microsoft", apple: "Apple" };
