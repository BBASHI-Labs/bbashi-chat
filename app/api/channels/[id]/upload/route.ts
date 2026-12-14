import { NextResponse } from "next/server";
import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { requireChannel } from "@/lib/access";
import { ownPage } from "@/lib/ownpage";
import { FILES_DIR, addMessage } from "@/lib/db";
import { publish } from "@/lib/events";

// A dropped file: the raw body streamed straight to disk (no buffering), then a chat message with it.
// POST /api/channels/<id>/upload?name=<file name>&text=<optional caption>, Content-Type = the file's type.
export const MAX_UPLOAD = Number(process.env.MAX_UPLOAD_MB ?? 200) * 1024 * 1024;
type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  if (!ownPage(req)) return new Response("Only from the chat itself.", { status: 403 });   // (proxy.ts does this for the rest)
  const id = Number((await ctx.params).id);
  const ok = await requireChannel(id, { takePart: true });
  if (ok instanceof Response) return ok;
  const me = ok.me;
  if (!ok.ch.allow.chat) return new Response("Chat is off in this channel.", { status: 403 });
  if (!req.body) return new Response("No file.", { status: 400 });
  const q = new URL(req.url).searchParams;
  const name = (q.get("name") ?? "file").replace(/[\u0000-\u001f/\\]/g, "_").slice(0, 120) || "file";
  const text = (q.get("text") ?? "").trim().slice(0, 4000);
  const type = (req.headers.get("content-type") ?? "application/octet-stream").split(";")[0].slice(0, 100);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD) return new Response("File too big.", { status: 413 });

  const fileId = randomBytes(12).toString("base64url");
  const dest = path.join(FILES_DIR, fileId);
  let size = 0;
  const count = new Transform({
    transform(chunk, _e, cb) { size += chunk.length; cb(size > MAX_UPLOAD ? new Error("too big") : null, chunk); },
  });
  try {
    await pipeline(Readable.fromWeb(req.body as import("node:stream/web").ReadableStream), count, createWriteStream(dest));
  } catch {
    await rm(dest, { force: true });
    return new Response(size > MAX_UPLOAD ? "File too big." : "Upload failed.", { status: size > MAX_UPLOAD ? 413 : 400 });
  }
  const m = addMessage(id, me, text, { id: fileId, name, size, type });
  publish({ type: "message", message: m });
  return NextResponse.json(m);
}
