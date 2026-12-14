// LiveKit carries voice and screens. The app only hands out join tokens and reads who is in a room.
//   LIVEKIT_URL         what browsers connect to (wss://…)
//   LIVEKIT_API_URL     what this server talks to (default: LIVEKIT_URL as http(s))
//   LIVEKIT_API_KEY / LIVEKIT_API_SECRET   (dev: LiveKit's --dev pair devkey / secret)
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";

const key = () => process.env.LIVEKIT_API_KEY ?? "devkey";
const secret = () => process.env.LIVEKIT_API_SECRET ?? "secret";
export const publicUrl = () => process.env.LIVEKIT_URL ?? "ws://127.0.0.1:7880";
const apiUrl = () => process.env.LIVEKIT_API_URL ?? publicUrl().replace(/^ws/, "http");

export const roomName = (channelId: number) => `ch-${channelId}`;

/** Per channel id: the people in its voice room. */
export type Presence = Record<number, { id: string; name: string; muted: boolean; sharing: boolean; camera: boolean }[]>;

/** What a person in a channel's call may send: always their mic, a camera and a screen only if the channel allows. */
export function sources(allow: { camera: boolean; screen: boolean }): TrackSource[] {
  return [TrackSource.MICROPHONE, ...(allow.camera ? [TrackSource.CAMERA] : []), ...(allow.screen ? [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO] : [])];
}

/** Who someone is in a call, as the start of their identity (then # and a random bit per join): an account, a guest's
 *  pass, or a typed name. Only this server gives these out (the name next to it is just for showing). */
export const callId = (w: { account: { id: number } | null; guest: { id: number } | null; name: string }) =>
  w.account ? `a${w.account.id}` : w.guest ? `g${w.guest.id}` : `n${Buffer.from(w.name).toString("base64url")}`;

/** A ticket into the call. Only good for a few minutes: it's needed to connect, once in LiveKit renews it itself. */
export async function joinToken(channelId: number, name: string, identity: string, allow: { camera: boolean; screen: boolean }): Promise<string> {
  const t = new AccessToken(key(), secret(), { identity, name, ttl: "3m" });
  t.addGrant({ room: roomName(channelId), roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: false, canPublishSources: sources(allow) });
  return t.toJwt();
}

/** The channel's rules changed: apply them to everyone already in its call (LiveKit stops what's no longer allowed). */
export async function applyRules(channelId: number, allow: { camera: boolean; screen: boolean }) {
  try {
    const ps = (await rooms().listParticipants(roomName(channelId))).filter((p) => !p.identity.startsWith("rec:"));
    await Promise.all(ps.map((p) => rooms().updateParticipant(roomName(channelId), p.identity, {
      permission: { canPublish: true, canSubscribe: true, canPublishData: true, canUpdateMetadata: false, canPublishSources: sources(allow) },
    })));
  } catch { /* no call going */ }
}

let client: RoomServiceClient | undefined;
const rooms = () => (client ??= new RoomServiceClient(apiUrl(), key(), secret()));

/** Push to talk on or off, for the others to see (a silent mic isn't a muted one). `who` is the caller's callId. */
export async function setPtt(channelId: number, identity: string, who: string, on: boolean) {
  if (!identity.startsWith(who + "#")) return;
  try { await rooms().updateParticipant(roomName(channelId), identity, { attributes: { ptt: on ? "1" : "0" } }); } catch { /* just left */ }
}

/** Everyone in every call. `may` says who is allowed to be there (lib/callguard.ts); the rest are taken out. */
export async function voicePresence(may: (channel: number, identity: string) => boolean): Promise<Presence> {
  const out: Presence = {};
  const list = await rooms().listRooms();
  // (not filtered by numParticipants: right after a join, LiveKit's room list can still say 0)
  await Promise.all(list.filter((r) => r.name.startsWith("ch-")).map(async (r) => {
    const channel = Number(r.name.slice(3)), all = await rooms().listParticipants(r.name);
    const ps = all.filter((p) => !p.identity.startsWith("rec:") && may(channel, p.identity));   // not the hidden recorder
    await Promise.all(all.filter((p) => !may(channel, p.identity)).map((p) => rooms().removeParticipant(r.name, p.identity).catch(() => {})));
    if (!ps.length) return;
    out[Number(r.name.slice(3))] = ps.map((p) => ({
      id: p.identity,
      name: p.name || p.identity,
      // TrackSource: 1 = camera, 2 = microphone, 3 = screen share
      // push-to-talk people are silent between presses, not muted
      muted: !p.tracks.some((t) => t.source === 2 && !t.muted) && p.attributes?.ptt !== "1",
      sharing: p.tracks.some((t) => t.source === 3),
      camera: p.tracks.some((t) => t.source === 1 && !t.muted),
    })).sort((a, b) => a.name.localeCompare(b.name));
  }));
  return out;
}

/** Someone was taken out of a channel: out of its call too (every device). `who`: their callId. */
export async function removeFromRoom(channelId: number, who: string) {
  try {
    const ps = await rooms().listParticipants(roomName(channelId));
    await Promise.all(ps.filter((p) => p.identity.startsWith(who + "#")).map((p) => rooms().removeParticipant(roomName(channelId), p.identity)));
  } catch { /* no call going */ }
}

export const kickEverywhere = (channels: number[], who: string) => Promise.all(channels.map((c) => removeFromRoom(c, who)));

export async function closeRoom(channelId: number) {
  try { await rooms().deleteRoom(roomName(channelId)); } catch { /* not open */ }
}

/** For /api/health: does the call server answer (its root says "OK")? */
export async function voiceUp(): Promise<boolean> {
  try { const r = await fetch(apiUrl(), { signal: AbortSignal.timeout(3000), cache: "no-store" }); return r.ok; } catch { return false; }
}
