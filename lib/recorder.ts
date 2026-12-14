// Recording calls in private channels (voices only), and their transcripts.
//
// A hidden participant ("rec:<id>", unseen by the others) joins the channel's LiveKit room and writes each person's
// microphone to its own raw file (16-bit, 24 kHz, mono), kept in step with the clock: silence is filled in for
// mutes and late joins, so every file starts at the recording's start. When it stops, ffmpeg makes one mixed Opus
// file for the chat, and each person's file goes to Scriberr (WhisperX) on its own, so
// the transcript knows exactly who said what without guessing voices. Scriberr's copies are deleted once read.
// Everything is deleted after 30 days (sweep below; the privacy page says so).
//   SCRIBERR_URL       e.g. http://scriberr:8080 (none: recordings, but no transcripts)
//   SCRIBERR_API_KEY   an API key made in Scriberr's settings
//   SCRIBERR_DEVICE    cuda (default, an NVIDIA card) or cpu; SCRIBERR_MODEL overrides the Whisper model
import { spawn } from "node:child_process";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeSync } from "node:fs";
import { readFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { AccessToken } from "livekit-server-sdk";
import type { Room as RtcRoom } from "@livekit/rtc-node";
import { addRecMessage, setMessageFile, DATA_DIR, deleteMessage, FILES_DIR, getMessage, getRecording, messageIdOfRec, newRecording, recordingsWhere,
  updateRecording, type RecLine, type RecRow } from "./db";
import { publish } from "./events";
import { publicUrl, roomName } from "./livekit";
import { site } from "./site";

const RATE = 24000;
export const KEEP_DAYS = 30;
const MAX_HOURS = 4;                    // a forgotten recording stops by itself
const REC_DIR = path.join(DATA_DIR, "recordings");
const dirOf = (id: number) => path.join(REC_DIR, String(id));

type Track = { name: string; fd: number; written: number };
type Active = { id: number; channel: number; by: string; started: number; room: RtcRoom | null; tracks: Map<string, Track>;
  emptyTimer?: NodeJS.Timeout; capTimer?: NodeJS.Timeout; byTimer?: NodeJS.Timeout; stopping?: boolean };
export type NowRecording = { id: number; by: string; started: number };

const g = globalThis as unknown as { __lvcRec?: { active: Map<number, Active>; swept?: boolean; sweep?: NodeJS.Timeout } };
const S: NonNullable<typeof g.__lvcRec> = (g.__lvcRec ??= { active: new Map() });

/** Per channel id: the recording going on there. */
export function recordingsNow(): Record<number, NowRecording> {
  return Object.fromEntries([...S.active.values()].map((a) => [a.channel, { id: a.id, by: a.by, started: a.started }]));
}
export const recordingIn = (channel: number): NowRecording | null => recordingsNow()[channel] ?? null;
const changed = () => publish({ type: "recording", recording: recordingsNow() });
const recUpdated = (rec: number) => { const mid = messageIdOfRec(rec), m = mid && getMessage(mid); if (m) publish({ type: "message-update", message: m }); };

const key = () => process.env.LIVEKIT_API_KEY ?? "devkey";
const secret = () => process.env.LIVEKIT_API_SECRET ?? "secret";
// the server reaches LiveKit directly (LIVEKIT_API_URL), not through the public address
const rtcUrl = () => (process.env.LIVEKIT_API_URL ?? publicUrl()).replace(/^http/, "ws");

export async function startRecording(channel: number, by: string): Promise<NowRecording> {
  const now = recordingIn(channel);
  if (now) return now;
  startSweep();
  const id = newRecording(channel, by);
  mkdirSync(dirOf(id), { recursive: true });
  const a: Active = { id, channel, by, started: Date.now(), room: null, tracks: new Map() };
  S.active.set(channel, a);
  try {
    const { Room, RoomEvent, TrackKind, TrackSource, AudioStream } = await import("@livekit/rtc-node");
    const t = new AccessToken(key(), secret(), { identity: `rec:${id}`, name: "Recording", ttl: `${MAX_HOURS + 1}h` });
    t.addGrant({ room: roomName(channel), roomJoin: true, canPublish: false, canPublishData: false, canSubscribe: true, hidden: true, recorder: true });
    const room = new Room();
    a.room = room;
    room
      .on(RoomEvent.TrackSubscribed, (track, pub, p) => {
        if (track.kind !== TrackKind.KIND_AUDIO || pub.source !== TrackSource.SOURCE_MICROPHONE) return;
        void pump(a, p.identity, p.name || p.identity, new AudioStream(track, RATE, 1));
      })
      .on(RoomEvent.ParticipantConnected, (p) => { clearTimeout(a.emptyTimer); if (p.name === a.by) clearTimeout(a.byTimer); })
      .on(RoomEvent.ParticipantDisconnected, (p) => {
        if (room.remoteParticipants.size === 0) emptySoon(a);
        // Only the starter can stop it, so when they leave it stops and saves by itself (unless they come back quickly).
        else if (p.name === a.by && ![...room.remoteParticipants.values()].some((x) => x.name === a.by)) starterGoneSoon(a);
      })
      .on(RoomEvent.Disconnected, () => { void stopRecording(channel); });
    await room.connect(rtcUrl(), await t.toJwt(), { autoSubscribe: true, dynacast: false });
    if (room.remoteParticipants.size === 0) emptySoon(a);
    a.capTimer = setTimeout(() => void stopRecording(channel), MAX_HOURS * 3600_000);
  } catch (e) {
    S.active.delete(channel);
    updateRecording(id, { status: "failed", ended: Date.now() });
    rmSync(dirOf(id), { recursive: true, force: true });
    throw new Error(`Couldn't start recording: ${(e as Error).message}`);
  }
  changed();
  return { id, by, started: a.started };
}

// Nobody left in the call: stop after a short while (unless someone comes back).
function emptySoon(a: Active) {
  clearTimeout(a.emptyTimer);
  a.emptyTimer = setTimeout(() => { if (a.room && a.room.remoteParticipants.size === 0) void stopRecording(a.channel); }, 20_000);
}

function starterGoneSoon(a: Active) {
  clearTimeout(a.byTimer);
  a.byTimer = setTimeout(() => { if (a.room && ![...a.room.remoteParticipants.values()].some((x) => x.name === a.by)) void stopRecording(a.channel); }, 20_000);
}

// One person's microphone into their file, in step with the clock.
async function pump(a: Active, identity: string, name: string, stream: ReadableStream<{ data: Int16Array; samplesPerChannel: number }>) {
  let t = a.tracks.get(identity);
  if (!t) {
    const n = a.tracks.size;
    t = { name, fd: openSync(path.join(dirOf(a.id), `${n}.pcm`), "w"), written: 0 };
    a.tracks.set(identity, t);
    appendFileSync(path.join(dirOf(a.id), "names.txt"), `${n}\t${name}\n`);
  }
  const reader = stream.getReader();
  try {
    for (;;) {
      const { value: f, done } = await reader.read();
      if (done || a.stopping) break;
      const due = Math.round(((Date.now() - a.started) / 1000) * RATE) - f.samplesPerChannel;
      if (due - t.written > RATE / 4) {   // a gap (muted, away, joined late): fill it with silence
        const gap = Buffer.alloc((due - t.written) * 2);
        writeSync(t.fd, gap); t.written = due;
      }
      writeSync(t.fd, Buffer.from(f.data.buffer, f.data.byteOffset, f.samplesPerChannel * 2));
      t.written += f.samplesPerChannel;
    }
  } catch { /* the track ended */ }
  reader.cancel().catch(() => {});
}

export async function stopRecording(channel: number) {
  const a = S.active.get(channel);
  if (!a || a.stopping) return;
  a.stopping = true;
  clearTimeout(a.emptyTimer); clearTimeout(a.capTimer); clearTimeout(a.byTimer);
  S.active.delete(channel);
  changed();
  const ended = Date.now();
  await a.room?.disconnect().catch(() => {});
  for (const t of a.tracks.values()) try { closeSync(t.fd); } catch {}
  updateRecording(a.id, { status: "saving", ended, duration: (ended - a.started) / 1000 });
  // Its card goes into the chat at once ("Saving the recording…"); the sound file is added when it is made (a long call takes a minute).
  if (tracksOf(a.id).length && !messageIdOfRec(a.id, a.channel)) {
    const m = addRecMessage(a.channel, a.by, a.id, null, ended);
    updateRecording(a.id, { message: m.id });
    publish({ type: "message", message: m });
  }
  void finish(a.id);
}

const ff = (args: string[]) => new Promise<void>((ok, bad) => {
  const p = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
  let err = ""; p.stderr.on("data", (d) => { err += d; });
  p.on("error", bad);
  p.on("close", (c) => (c === 0 ? ok() : bad(new Error(err.trim().slice(-300) || `ffmpeg ${c}`))));
});

function tracksOf(id: number): { file: string; name: string }[] {
  const dir = dirOf(id);
  let names: Record<string, string> = {};
  try { names = Object.fromEntries(readFileSync(path.join(dir, "names.txt"), "utf8").trim().split("\n").map((l) => l.split("\t"))); } catch {}
  return existsSync(dir) ? readdirSync(dir).filter((f) => /^\d+\.pcm$/.test(f) && statSync(path.join(dir, f)).size > RATE)   // under half a second: nothing said
    .map((f) => ({ file: path.join(dir, f), name: names[f.replace(".pcm", "")] ?? "Someone" })) : [];
}

// Stopped: make the mixed sound file, post it in the chat, then the transcript.
async function finish(id: number) {
  const r = getRecording(id);
  if (!r) return;
  const tracks = tracksOf(id);
  if (!tracks.length) { updateRecording(id, { status: "failed" }); rmSync(dirOf(id), { recursive: true, force: true }); return; }
  try {
    const fileId = `rec${id}-${randomBytes(6).toString("hex")}`, out = path.join(FILES_DIR, fileId);
    const raw = (f: string) => ["-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", f];
    await ff([...tracks.flatMap((t) => raw(t.file)),
      ...(tracks.length > 1 ? ["-filter_complex", `amix=inputs=${tracks.length}:duration=longest:normalize=0`] : []),
      "-c:a", "libopus", "-b:a", "48k", "-f", "ogg", out + ".part"]);
    await rename(out + ".part", out);
    const size = statSync(out).size, day = new Date(r.started).toISOString().slice(0, 16).replace("T", " ").replace(":", "-");
    const scribe = !!process.env.SCRIBERR_URL && !!process.env.SCRIBERR_API_KEY;
    updateRecording(id, { status: scribe ? "transcribing" : "done", expires: r.started + KEEP_DAYS * 86400_000,
      people: JSON.stringify([...new Set(tracks.map((t) => t.name))]) });
    const file = { id: fileId, name: `Recording ${day}.ogg`, size, type: "audio/ogg" }, mid = messageIdOfRec(id, r.channel);
    if (!mid) {
      const m = addRecMessage(r.channel, r.by, id, file, r.ended ?? Date.now());
      updateRecording(id, { message: m.id });
      publish({ type: "message", message: m });
    } else { setMessageFile(mid, file); recUpdated(id); }
    if (scribe) await transcribe(id, tracks);
    else rmSync(dirOf(id), { recursive: true, force: true });
  } catch (e) {
    console.error(`recording ${id}:`, (e as Error).message);
    updateRecording(id, { status: "failed" }); recUpdated(id);
  }
}

// On an NVIDIA card: the best model. Without one (SCRIBERR_DEVICE=cpu): a smaller one that a processor can manage.
const scribeWith = () => process.env.SCRIBERR_DEVICE === "cpu" ? { model: process.env.SCRIBERR_MODEL || "small", device: "cpu", compute_type: "int8", batch_size: 4 }
  : { model: process.env.SCRIBERR_MODEL || "large-v3", device: "cuda", compute_type: "float16", batch_size: 8 };

async function scriberr(p: string, init: RequestInit = {}) {
  const r = await fetch(new URL(p, process.env.SCRIBERR_URL), { ...init, headers: { "X-API-Key": process.env.SCRIBERR_API_KEY!, ...init.headers },
    signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`Scriberr ${p}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

// Each person on their own (exact names, no voice guessing), then merged in time order.
async function transcribe(id: number, tracks: { file: string; name: string }[]) {
  const jobs: { job: string; name: string }[] = [];
  try {
    for (const t of tracks) {
      const ogg = t.file.replace(/\.pcm$/, ".ogg");
      if (!existsSync(ogg)) await ff(["-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", t.file, "-ac", "1", "-ar", "16000", "-c:a", "libopus", "-b:a", "32k", ogg]);
      const form = new FormData();
      form.append("audio", new Blob([await readFile(ogg)], { type: "audio/ogg" }), `rec${id}-${jobs.length}.ogg`);
      form.append("title", `${site().name} recording ${id} (${jobs.length + 1}/${tracks.length})`);
      const up = await scriberr("/api/v1/transcription/upload", { method: "POST", body: form }) as { id: string };
      jobs.push({ job: up.id, name: t.name });
      await scriberr(`/api/v1/transcription/${up.id}/start`, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ model_family: "whisper", ...scribeWith(),
          task: "transcribe", diarize: false, vad_method: "silero" }) });
    }
    const lines: RecLine[] = [];
    const until = Date.now() + 3 * 3600_000;
    for (const j of jobs) {
      for (;;) {
        const s = await scriberr(`/api/v1/transcription/${j.job}/status`) as { status: string; error_message?: string };
        if (s.status === "completed") break;
        if (s.status === "failed") throw new Error(`transcription failed: ${s.error_message ?? ""}`);
        if (Date.now() > until) throw new Error("transcription took too long");
        await new Promise((ok) => setTimeout(ok, 5000));
      }
      const tr = await scriberr(`/api/v1/transcription/${j.job}/transcript`) as { transcript?: { segments?: { start: number; end: number; text: string }[] } };
      for (const s of tr.transcript?.segments ?? []) if (s.text?.trim()) lines.push({ t: s.start, e: s.end, name: j.name, text: s.text.trim() });
    }
    lines.sort((a, b) => a.t - b.t);
    updateRecording(id, { status: "done", transcript: JSON.stringify(lines) });
    rmSync(dirOf(id), { recursive: true, force: true });
  } catch (e) {
    console.error(`recording ${id} transcript:`, (e as Error).message);
    updateRecording(id, { status: "failed" });
    rmSync(dirOf(id), { recursive: true, force: true });
  } finally {
    // Scriberr keeps nothing of ours
    for (const j of jobs) await scriberr(`/api/v1/transcription/${j.job}`, { method: "DELETE" }).catch(() => {});
  }
  recUpdated(id);
}

// Hourly: delete recordings past their 30 days. On the first start after a restart: finish what a restart
// interrupted (a recording that was going on is saved with what it had).
export function startSweep() {
  if (!S.swept) {
    S.swept = true;
    for (const r of recordingsWhere(["recording", "saving", "transcribing"])) {
      if (r.status === "recording") updateRecording(r.id, { status: "saving", ended: r.ended ?? Date.now(), duration: (Date.now() - r.started) / 1000 });
      if (r.status === "transcribing" && !existsSync(dirOf(r.id))) { updateRecording(r.id, { status: "failed" }); continue; }
      void (r.status === "transcribing" ? transcribe(r.id, tracksOf(r.id)) : finish(r.id));
    }
    rescue();
  }
  if (!S.sweep) { S.sweep = setInterval(sweep, 3600_000); sweep(); }
}
// Never lose one: a finished recording that isn't in its chat (no message, or only a deleted one from before numbers were
// kept unique) is posted now from its sound file; one that failed while its voices are still kept is tried again.
function rescue() {
  let files: string[] = [];
  try { files = readdirSync(FILES_DIR); } catch {}
  for (const r of recordingsWhere(["done", "transcribing", "failed"])) {
    const mid = messageIdOfRec(r.id, r.channel);
    if (mid && getMessage(mid)?.file) continue;
    if (r.expires && r.expires < Date.now()) continue;
    const file = files.filter((f) => f.startsWith(`rec${r.id}-`)).map((f) => ({ f, st: statSync(path.join(FILES_DIR, f)) }))
      .filter((x) => x.st.mtimeMs >= r.started).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs)[0];
    if (!file) { if (r.status === "failed" && tracksOf(r.id).length) void finish(r.id); continue; }
    const day = new Date(r.started).toISOString().slice(0, 16).replace("T", " ").replace(":", "-");
    const att = { id: file.f, name: `Recording ${day}.ogg`, size: file.st.size, type: "audio/ogg" };
    if (mid) { setMessageFile(mid, att); updateRecording(r.id, r.expires ? {} : { expires: r.started + KEEP_DAYS * 86400_000 }); recUpdated(r.id); continue; }
    const m = addRecMessage(r.channel, r.by, r.id, att, r.ended ?? Date.now());
    updateRecording(r.id, { message: m.id, ...(r.expires ? {} : { expires: r.started + KEEP_DAYS * 86400_000 }) });
    publish({ type: "message", message: m });
    console.log(`recording ${r.id}: was missing from the chat, posted again`);
  }
}

function sweep() {
  for (const r of recordingsWhere(["done", "failed", "transcribing"]) as RecRow[]) {
    if (!r.expires || r.expires > Date.now()) continue;
    const mid = messageIdOfRec(r.id, r.channel);
    if (mid) {
      const file = deleteMessage(mid);
      if (file) void unlink(path.join(FILES_DIR, path.basename(file))).catch(() => {});
      const m = getMessage(mid); if (m) publish({ type: "message-update", message: m });
    }
    rmSync(dirOf(r.id), { recursive: true, force: true });
  }
}

/** null: no transcript (none was made: no transcription machine set up). */
export function transcriptOf(id: number): RecLine[] | null {
  try { const t = getRecording(id)?.transcript; return t ? JSON.parse(t) : null; } catch { return null; }
}
