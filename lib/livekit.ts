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

export async function joinToken(channelId: number, name: string, identity: string, allow: { camera: boolean; screen: boolean }): Promise<string> {
  const t = new AccessToken(key(), secret(), { identity, name, ttl: "12h" });
  t.addGrant({ room: roomName(channelId), roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: true, canPublishSources: sources(allow) });
  return t.toJwt();
}

/** The channel's rules changed: apply them to everyone already in its call (LiveKit stops what's no longer allowed). */
export async function applyRules(channelId: number, allow: { camera: boolean; screen: boolean }) {
  try {
    const ps = (await rooms().listParticipants(roomName(channelId))).filter((p) => !p.identity.startsWith("rec:"));
    await Promise.all(ps.map((p) => rooms().updateParticipant(roomName(channelId), p.identity, {
      permission: { canPublish: true, canSubscribe: true, canPublishData: true, canUpdateMetadata: true, canPublishSources: sources(allow) },
    })));
  } catch { /* no call going */ }
}

let client: RoomServiceClient | undefined;
const rooms = () => (client ??= new RoomServiceClient(apiUrl(), key(), secret()));

export async function voicePresence(): Promise<Presence> {
  const out: Presence = {};
  const list = await rooms().listRooms();
  // (not filtered by numParticipants: right after a join, LiveKit's room list can still say 0)
  await Promise.all(list.filter((r) => r.name.startsWith("ch-")).map(async (r) => {
    const ps = (await rooms().listParticipants(r.name)).filter((p) => !p.identity.startsWith("rec:"));   // not the hidden recorder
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

/** Someone was taken out of a channel: out of its call too (every device). */
export async function removeFromRoom(channelId: number, name: string) {
  try {
    const ps = await rooms().listParticipants(roomName(channelId));
    await Promise.all(ps.filter((p) => (p.name || p.identity) === name).map((p) => rooms().removeParticipant(roomName(channelId), p.identity)));
  } catch { /* no call going */ }
}

export async function closeRoom(channelId: number) {
  try { await rooms().deleteRoom(roomName(channelId)); } catch { /* not open */ }
}

/** For /api/health: does the call server answer (its root says "OK")? */
export async function voiceUp(): Promise<boolean> {
  try { const r = await fetch(apiUrl(), { signal: AbortSignal.timeout(3000), cache: "no-store" }); return r.ok; } catch { return false; }
}
