// Prints the invite link to hand to friends.  `npm run invite`          the link
//                                             `npm run invite -- --new` a new link (the old one stops working,
//                                                                        everyone must open the new one once)
// In the container: docker exec <container> node scripts/invite.mjs [--new]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";

const dir = path.resolve(process.env.DATA_DIR ?? "data");
const f = path.join(dir, "invite.txt");
if (process.env.INVITE_CODE) { console.error("INVITE_CODE is set in the environment; change it there."); }
let code = process.env.INVITE_CODE || (existsSync(f) ? readFileSync(f, "utf8").trim() : "");
if (!code || process.argv.includes("--new")) {
  if (process.env.INVITE_CODE) process.exit(1);
  mkdirSync(dir, { recursive: true });
  code = randomBytes(12).toString("base64url");
  writeFileSync(f, code + "\n", { mode: 0o600 });
}
const base = (process.env.PUBLIC_URL ?? "http://127.0.0.1:3100").replace(/\/$/, "");
console.log(`${base}/join/${code}`);
