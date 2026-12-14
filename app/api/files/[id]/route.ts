import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { canOpen, viewer, whoOf } from "@/lib/access";
import { FILES_DIR, getChannel, getFile } from "@/lib/db";

// A shared file. Pictures, sound and video show in place; everything else downloads.
const INLINE = /^(image\/(png|jpeg|gif|webp|avif)|video\/(mp4|webm)|audio\/(mpeg|ogg|wav|webm|mp4))$/;

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const v = await viewer();
  if (!v.ok) return new Response("Open your invite link first.", { status: 401 });
  const id = (await ctx.params).id;
  const f = /^[\w-]+$/.test(id) ? getFile(id) : undefined;
  if (!f) return new Response("Not found.", { status: 404 });
  const ch = getChannel(f.channel);
  if (ch && !canOpen(ch, whoOf(v))) return new Response("Not found.", { status: 404 });
  const p = path.join(FILES_DIR, f.id);
  const { size } = await stat(p);
  const inline = INLINE.test(f.type) && !new URL(req.url).searchParams.has("download");
  const headers: Record<string, string> = {
    "Content-Type": inline ? f.type : "application/octet-stream",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
  };
  // Ranges, so videos can seek (and Safari plays them at all).
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m && size > 0) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    headers["Content-Length"] = String(end - start + 1);
    return new Response(Readable.toWeb(createReadStream(p, { start, end })) as ReadableStream, { status: 206, headers });
  }
  headers["Content-Length"] = String(size);
  return new Response(Readable.toWeb(createReadStream(p)) as ReadableStream, { headers });
}
