import { NextResponse } from "next/server";
import { rm } from "node:fs/promises";
import path from "node:path";
import { isSiteOwner, siteOwnerId, viewer } from "@/lib/access";
import { accountById, deleteAccount, setBlocked } from "@/lib/accounts";
import { adminGate, people } from "@/lib/admin";
import { FILES_DIR, channelActivity, closeReport, deleteChannel, deleteMessage, getChannel, getMessage, listChannels, listReports, membersOf } from "@/lib/db";
import { publish } from "@/lib/events";
import { closeRoom, removeFromRoom } from "@/lib/livekit";

// The site owner's page: every channel (private ones too: name, owner, people, activity) and reports.
// Used by the shield page in the app (signed in as the site owner) and by the admin site (its own address).
// POST { report: id } marks a report dealt with; { deleteMessage: id }, { deleteChannel: id };
// people: { block: accountId }, { unblock: accountId }, { remove: accountId }.
async function owner() {
  if (await adminGate()) return true;
  const v = await viewer();
  return v.ok && isSiteOwner(v.account);
}
async function kickEverywhere(name: string) { await Promise.all(listChannels().map((c) => removeFromRoom(c.id, name))); }

export async function GET() {
  if (!(await owner())) return new Response("Only the site owner.", { status: 403 });
  const channels = listChannels().map((c) => ({ id: c.id, name: c.name, kind: c.kind, house: c.owner === null,
    owner: c.owner === null ? null : accountById(c.owner)?.name ?? null,
    people: c.kind === "private" ? membersOf(c.id).length + (c.owner === null ? 0 : 1) : null, ...channelActivity(c.id) }));
  const reports = listReports().map((r) => {
    const m = getMessage(r.message);
    return { id: r.id, channel: r.channel, channelName: getChannel(r.channel)?.name ?? null, by: r.by, reason: r.reason, at: r.at, done: r.done,
      message: m ? { id: m.id, author: m.author, text: m.deleted ? null : m.text, file: m.file?.name ?? null } : null };
  });
  const everyone = people(siteOwnerId()).map((p) => ({ id: p.id, name: p.name, lastOn: p.lastOn, blocked: !!p.blocked, owner: p.owner }));
  return NextResponse.json({ channels, reports, people: everyone });
}

export async function POST(req: Request) {
  if (!(await owner())) return new Response("Only the site owner.", { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (b.report) closeReport(Number(b.report));
  if (b.deleteMessage) {
    const m = getMessage(Number(b.deleteMessage));
    if (m && !m.deleted) {
      const file = deleteMessage(m.id);
      if (file) await rm(path.join(FILES_DIR, path.basename(file)), { force: true });
      publish({ type: "message-update", message: getMessage(m.id)! });
    }
  }
  if (b.deleteChannel) {
    const id = Number(b.deleteChannel);
    if (listChannels().length <= 1) return new Response("Keep at least one channel.", { status: 400 });
    if (getChannel(id)) {
      const files = deleteChannel(id);
      await Promise.all(files.map((f) => rm(path.join(FILES_DIR, f), { force: true })));
      await closeRoom(id);
      publish({ type: "channels" });
    }
  }
  for (const k of ["block", "unblock", "remove"] as const) {
    if (b[k] === undefined) continue;
    const a = accountById(Number(b[k]));
    if (!a) return new Response("No such account.", { status: 404 });
    if (a.id === siteOwnerId()) return new Response("That's you, the site owner.", { status: 400 });
    if (k === "remove") deleteAccount(a.id); else setBlocked(a.id, k === "block");
    if (k !== "unblock") await kickEverywhere(a.name);
    publish({ type: "channels" }); publish({ type: "ranks" });
  }
  publish({ type: "reports" });
  return new Response(null, { status: 204 });
}
