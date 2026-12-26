"use client";
// Voice, cameras and screens: one LiveKit room at a time (the channel you joined).
import { useCallback, useEffect, useRef, useState } from "react";
import type { Room, RemoteParticipant, RemoteAudioTrack, RemoteTrack, RemoteTrackPublication, Participant, LocalTrackPublication, LocalAudioTrack, LocalTrack, Track, TrackPublication } from "livekit-client";

// The voice engine (livekit-client, the biggest piece of the page) loads only when you join voice:
// people who just read the chat never download it, and the first load is lighter for everyone.
type LK = typeof import("livekit-client");
let lk: LK | null = null;
let lkLoading: Promise<LK> | null = null;
const loadLK = async (): Promise<LK> => (lk ??= await (lkLoading ??= import("livekit-client")));
/** Start loading the voice engine early (the pointer is on a Join button), so joining feels quicker. */
export const warmVoice = () => { void loadLK().catch(() => {}); };
// Track sources and kinds are plain strings in LiveKit; spelled out so they work before it has loaded.
const SRC = { Microphone: "microphone", Camera: "camera", ScreenShare: "screen_share", ScreenShareAudio: "screen_share_audio" } as unknown as typeof Track.Source;
const KIND = { Audio: "audio", Video: "video" } as unknown as typeof Track.Kind;

/** `video`: their camera, when it is on (and, for others, received). */
import { loadNoise, loadSensitivity, makeGate, saveNoise, saveSensitivity, type Gate } from "./gate";
import { chime } from "./sounds";
import { desktop, overlayNote } from "./desktop";
import { loadKey, loadMode, saveKey, saveMode, typing, type PttKey, type TalkMode } from "./ptt";

export type Person = { id: string; name: string; me: boolean; speaking: boolean; muted: boolean; sharing: boolean; video: Track | null };
// id: one share (person + track; someone can share several screens at once), who: the person; n of: "screen 2" when they share more than one.
export type Screen = { id: string; who: string; name: string; me: boolean; track: Track; sound: boolean; n: number; of: number };   // sound: their computer's sound comes along

export type Device = { id: string; label: string };

export type Voice = {
  channelId: number | null;
  state: "idle" | "connecting" | "connected" | "reconnecting";
  people: Person[];
  screens: Screen[];
  muted: boolean;
  deafened: boolean;
  sharing: boolean;
  camera: boolean;
  error: string;
  canShare: boolean;
  /** Join a channel's call. mic: false = mic off (just to watch, share or show your camera); then: start that at once. */
  join: (channelId: number, opts?: { mic?: boolean; then?: "screen" | "camera" }) => Promise<void>;
  /** In the call without talking: just to share your screen, show your camera or watch (null = a normal voice call).
   *  Sharing or the camera alone: stopping it takes you out of the call. Switching the mic on makes it a voice call. */
  onlyFor: null | "screen" | "camera" | "watch";
  leave: () => Promise<void>;
  toggleMute: () => Promise<void>;
  toggleDeafen: () => void;
  toggleShare: (kind?: ShareKind) => Promise<void>;
  /** Share (another) screen or window next to what is already being shared. */
  addShare: (kind: ShareKind) => Promise<void>;
  /** Stop one share (its id), or all of them. */
  stopShare: (id?: string) => Promise<void>;
  /** How many screens you are sharing right now. */
  myShares: number;
  shareNote: "" | ShareKind;   // your share started without sound: which kind you picked
  dismissShareNote: () => void;
  reshareWithSound: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  cameras: Device[];
  camId: string;
  setCam: (id: string) => Promise<void>;
  mics: Device[];
  speakers: Device[];
  micId: string;
  speakerId: string;
  canPickSpeaker: boolean;
  setMic: (id: string) => Promise<void>;
  setSpeaker: (id: string) => Promise<void>;
  refreshDevices: () => Promise<void>;
  micLevel: () => number;
  talkMode: TalkMode;          // "open": mic on while unmuted; "ptt": only while the key is held
  setTalkMode: (m: TalkMode) => void;
  pttKey: PttKey;
  setPttKey: (k: PttKey) => void;
  talking: boolean;            // push to talk: the key is held right now
  helper: boolean;             // the push-to-talk helper (hears the key inside games) is connected
  sensitivity: number;         // mic gate, 0 (off) .. 100
  setSensitivity: (s: number) => void;
  micOpen: () => boolean;      // is the gate letting your voice through right now
  noise: boolean;              // noise removal (crunching, sipping, keys) on this device
  setNoise: (on: boolean) => void;
  dataSaver: boolean;          // this device: smaller video in and out (screens 720p, cameras small)
  setDataSaver: (on: boolean) => void;
  volumes: Record<string, PersonVolume>;   // by name: how loud you hear them (just for you)
  setVolumeOf: (name: string, v: PersonVolume) => void;
  /** Screens whose sound you switched on (a screen's sound starts muted for you); hidden screens are never heard. */
  screenSoundOn: ReadonlySet<string>;
  setScreenSound: (id: string, on: boolean) => void;
  setScreenHidden: (id: string, hidden: boolean) => void;
  recAsk: { channel: number; opts: JoinOpts; rec: { id: number; by: string; started: number } } | null;   // joining a recorded call: asked first
  answerRec: (yes: boolean) => void;
};
export type PersonVolume = { v: number; m: boolean; s?: number };   // voice 0..2, muted for you, their screen's sound 0..2 (above 1: boosted)
/** "window": a game or app window (picture only: browsers never give a window's sound);
 *  "screen": the entire screen, with the computer's sound where the browser offers it (Windows). */
export type ShareKind = "window" | "screen";
/** How sharp your screen share goes out: 720p by default, more if you want it. */
export type ShareQuality = "720" | "1080" | "1440" | "max";
export const loadShareQuality = (): ShareQuality => { try { const q = localStorage.getItem("lvc:shareQ"); return q === "1080" || q === "1440" || q === "max" ? q : "720"; } catch { return "720"; } };
// Closing the share chooser without picking: browsers say NotAllowedError; the app's own picker window (older apps)
// ends in an AbortError or "Permission denied". None of these is a failure worth a red line.
const shareCancelled = (e: unknown) => { const x = e as Error; return x?.name === "NotAllowedError" || x?.name === "AbortError" || /permission|denied|cancel|abort/i.test(x?.message ?? ""); };
// Changing it while you share applies straight away (the call listens for this event and resends your screen).
// Only an actual change restarts a running share at the new size (the app's picker saves it on every Share, and
// restarting then stopped the share already going out while the new one waited).
export const saveShareQuality = (q: ShareQuality) => {
  if (loadShareQuality() === q) return;
  try { localStorage.setItem("lvc:shareQ", q); } catch {}
  dispatchEvent(new Event("lvc:shareQ"));
};

// Chosen devices are remembered on this device.
const load = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };
// A device's id can change between visits (plugged into another USB port, Bluetooth re-paired, Safari makes new ids
// per visit), so its name is kept too. Before joining, the saved choice is matched again: by id, else by name; a
// device that is gone falls back to the system's default instead of asking for an id that no longer exists (the
// menu then showed the old pick while the browser quietly used another mic).
const DEV_KEYS = [["lvc:mic", "audioinput"], ["lvc:speaker", "audiooutput"], ["lvc:camera", "videoinput"]] as const;
async function saveDevice(key: string, kind: MediaDeviceKind, id: string) {
  save(key, id);
  try { const d = (await navigator.mediaDevices.enumerateDevices()).find((x) => x.kind === kind && x.deviceId === id); save(key + ":name", d?.label ?? ""); } catch {}
}
async function matchSavedDevices() {
  let all: MediaDeviceInfo[];
  try { all = await navigator.mediaDevices.enumerateDevices(); } catch { return; }
  for (const [key, kind] of DEV_KEYS) {
    const id = load(key);
    if (!id || id === "default") continue;
    const list = all.filter((d) => d.kind === kind);
    if (!list.some((d) => d.label)) continue;              // names hidden (not allowed yet): can't tell, leave it
    if (list.some((d) => d.deviceId === id)) { if (!load(key + ":name")) save(key + ":name", list.find((d) => d.deviceId === id)!.label); continue; }
    const name = load(key + ":name"), same = name ? list.find((d) => d.label === name) : undefined;
    if (same) { save(key, same.deviceId); continue; }
    save(key, ""); save(key + ":name", "");                 // gone: the system's default from now on
  }
}
/** Tells the others whether this person uses push to talk (the server sets it: nobody can change how they show up themselves). */
const tellPtt = (room: Room, ptt: boolean) => { if ((room.localParticipant.attributes?.ptt === "1") !== ptt) void fetch("/api/voice", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ channelId: Number(room.name.replace("ch-", "")), identity: room.localParticipant.identity, ptt }) }).catch(() => {}); };
const told = () => { void fetch("/api/voice", { method: "PATCH" }).catch(() => {}); };

// Every screen someone shares (the first by LiveKit's own share, more as extra tracks named "s2:…"), oldest first,
// and the sound that came with one: the extra's own ("s2:…:a"), else the first share's.
const EXTRA = "s2:";
function screenPubs(p: Participant) {
  return [...p.trackPublications.values()].filter((x) => x.source === SRC.ScreenShare)
    .sort((a, b) => Number(a.trackName.startsWith(EXTRA)) - Number(b.trackName.startsWith(EXTRA)) || a.trackName.localeCompare(b.trackName));
}
function soundOf(p: Participant, pub: TrackPublication) {
  const extra = pub.trackName.startsWith(EXTRA);
  return [...p.trackPublications.values()].find((x) => x.source === SRC.ScreenShareAudio
    && (extra ? x.trackName === pub.trackName + ":a" : !x.trackName.startsWith(EXTRA)));
}

function personOf(p: Participant, me: boolean): Person {
  const mic = p.getTrackPublication(SRC.Microphone);
  const cam = p.getTrackPublication(SRC.Camera);
  return {
    id: p.identity, name: p.name || p.identity, me, speaking: p.isSpeaking,
    // Push-to-talk people are silent between presses but not "muted": they say so in an attribute.
    muted: (!mic || mic.isMuted) && p.attributes?.ptt !== "1", sharing: !!p.getTrackPublication(SRC.ScreenShare),
    video: cam?.track && !cam.isMuted ? cam.track : null,
  };
}

// Above 100%: a browser's audio element stops at 1, so a person turned up past that is played through this one
// Web Audio context instead (LiveKit then sets a gain node, up to 2). Only those people: everyone else stays on plain
// elements. Deafen suspends it; the chosen speaker is its sink too.
let boostCtx: AudioContext | null = null;
function boost(): AudioContext {
  if (!boostCtx) {
    boostCtx = new AudioContext();
    const out = load("lvc:speaker");
    if (out) void (boostCtx as AudioContext & { setSinkId?: (id: string) => Promise<void> }).setSinkId?.(out).catch(() => {});
  }
  return boostCtx;
}

export function useVoice(): Voice {
  const roomRef = useRef<Room | null>(null);
  const audioBox = useRef<HTMLDivElement | null>(null);
  const [channelId, setChannelId] = useState<number | null>(null);
  const [state, setState] = useState<Voice["state"]>("idle");
  const [people, setPeople] = useState<Person[]>([]);
  const [screens, setScreens] = useState<Screen[]>([]);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  // Data saver (per device): watch screens at 720p and cameras at the smallest size; send yours smaller too.
  const [dataSaver, setSaverState] = useState(false);
  const saver = useRef(false);
  useEffect(() => { saver.current = load("lvc:saver") === "1"; setSaverState(saver.current); }, []);
  const applyQuality = (pub: RemoteTrackPublication) => {
    if (pub.kind !== KIND.Video) return;
    pub.setVideoQuality(saver.current ? lk!.VideoQuality.LOW : lk!.VideoQuality.HIGH);
  };
  const [sharing, setSharing] = useState(false);
  const [myShares, setMyShares] = useState(0);
  const [onlyFor, setOnlyForState] = useState<Voice["onlyFor"]>(null);
  const onlyRef = useRef<Voice["onlyFor"]>(null);
  const setOnlyFor = (v: Voice["onlyFor"]) => { onlyRef.current = v; setOnlyForState(v); };
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState("");
  // The call is being recorded: asked before going in (yes joins with the recording's id, the server checks it).
  const [recAsk, setRecAsk] = useState<{ channel: number; opts: JoinOpts; rec: { id: number; by: string; started: number } } | null>(null);
  const deafRef = useRef(false);
  const [canShare, setCanShare] = useState(false);
  const [mics, setMics] = useState<Device[]>([]);
  const [speakers, setSpeakers] = useState<Device[]>([]);
  const [cameras, setCameras] = useState<Device[]>([]);
  const [camId, setCamId] = useState("");
  const [micId, setMicId] = useState("");
  const [speakerId, setSpeakerId] = useState("");
  const [canPickSpeaker, setCanPickSpeaker] = useState(false);
  const [talkMode, setTalkModeState] = useState<TalkMode>("open");
  const [pttKey, setPttKeyState] = useState<PttKey>({ kind: "key", code: "Backquote" });
  const [talking, setTalking] = useState(false);
  const [helper, setHelper] = useState(false);
  const pttFns = useRef({ press: () => {}, letGo: () => {}, sendKey: () => {} });
  const [sensitivity, setSensState] = useState(0);
  const gate = useRef<Gate | null>(null);
  const [volumes, setVolumes] = useState<Record<string, PersonVolume>>({});
  const volRef = useRef<Record<string, PersonVolume>>({});
  // Push to talk lives in refs so key handlers see it at once: mode, key, held, and "blocked" (the mute button in PTT mode).
  const ptt = useRef({ mode: "open" as TalkMode, key: { kind: "key", code: "Backquote" } as PttKey, held: false, blocked: false, release: 0 as ReturnType<typeof setTimeout> | 0 });

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const all = await navigator.mediaDevices.enumerateDevices();
    const list = (kind: MediaDeviceKind, word: string) => all.filter((d) => d.kind === kind && d.deviceId !== "communications")
      .map((d, i) => ({ id: d.deviceId, label: d.label || (d.deviceId === "default" ? "Default" : `${word} ${i + 1}`) }));
    setMics(list("audioinput", "Microphone"));
    setSpeakers(list("audiooutput", "Speaker"));
    setCameras(list("videoinput", "Camera"));
  }, []);

  useEffect(() => {
    setMicId(load("lvc:mic")); setSpeakerId(load("lvc:speaker")); setCamId(load("lvc:camera"));
    ptt.current.mode = loadMode(); ptt.current.key = loadKey();
    setSensState(loadSensitivity());
    try { volRef.current = JSON.parse(localStorage.getItem("lvc:vols") || "{}"); } catch { volRef.current = {}; }
    setVolumes(volRef.current);
    setTalkModeState(ptt.current.mode); setPttKeyState(ptt.current.key);
    setCanPickSpeaker(typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype);
    void refreshDevices();
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshDevices);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refreshDevices);
  }, [refreshDevices]);

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia);
    const box = document.createElement("div");
    box.hidden = true;
    document.body.appendChild(box);
    audioBox.current = box;
    return () => { box.remove(); void roomRef.current?.disconnect(); };
  }, []);

  // A screen's sound starts muted for each viewer: it plays only once you switch it on ("Hear sound"
  // on the screen), and never while you've hidden that screen. Muted means paused: the server stops sending it to you.
  const [soundOn, setSoundOn] = useState<ReadonlySet<string>>(new Set());
  const soundOnRef = useRef(new Set<string>()), hiddenScr = useRef(new Set<string>());
  const applyHeard = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    for (const p of room.remoteParticipants.values())
      for (const pub of screenPubs(p)) {
        const id = p.identity + "|" + pub.trackSid, on = soundOnRef.current.has(id) && !hiddenScr.current.has(id);
        const snd = soundOf(p, pub) as RemoteTrackPublication | undefined;
        if (snd && snd.isEnabled !== on) snd.setEnabled(on);
      }
  }, []);
  const setScreenSound = useCallback((id: string, on: boolean) => {
    const next = new Set(soundOnRef.current);
    if (on) next.add(id); else next.delete(id);
    soundOnRef.current = next; setSoundOn(next);
    applyHeard();
  }, [applyHeard]);
  const setScreenHidden = useCallback((id: string, hidden: boolean) => {
    if (hidden === hiddenScr.current.has(id)) return;
    if (hidden) hiddenScr.current.add(id); else hiddenScr.current.delete(id);
    applyHeard();
  }, [applyHeard]);

  const sync = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    const all = [room.localParticipant, ...room.remoteParticipants.values()];
    setPeople(all.map((p) => personOf(p, p === room.localParticipant)).sort((a, b) => a.name.localeCompare(b.name)));
    const s: Screen[] = [];
    for (const p of all) {
      const pubs = screenPubs(p).filter((x) => x.track);
      pubs.forEach((pub, i) => s.push({ id: p.identity + "|" + pub.trackSid, who: p.identity, name: p.name || p.identity, me: p === room.localParticipant,
        track: pub.track!, sound: !!soundOf(p, pub), n: i + 1, of: pubs.length }));
    }
    setScreens(s);
    setMyShares(screenPubs(room.localParticipant).length);
    applyHeard();
    const mic = room.localParticipant.getTrackPublication(SRC.Microphone);
    setMuted(ptt.current.mode === "ptt" ? ptt.current.blocked || !mic : !mic || mic.isMuted);
    setSharing(!!room.localParticipant.getTrackPublication(SRC.ScreenShare));
    const cam = room.localParticipant.getTrackPublication(SRC.Camera);
    setCamera(!!cam && !cam.isMuted);
  }, []);

  const reset = useCallback(() => {
    roomRef.current = null; gate.current = null;
    setChannelId(null); setState("idle"); setPeople([]); setScreens([]); setSharing(false); setMyShares(0); setCamera(false); setOnlyFor(null);
    if (audioBox.current) audioBox.current.innerHTML = "";
  }, []);

  // join/leave chimes; quiet while deafened
  const ding = useCallback((kind: "join" | "leave") => { if (!deafRef.current) chime(kind, load("lvc:speaker")); }, []);

  const leave = useCallback(async () => {
    const room = roomRef.current;
    if (room) ding("leave");
    reset();
    await room?.disconnect();
    told();
  }, [reset]);
  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  // Push to talk. The mic stays published; between presses its track is muted (fast to flip, no renegotiation).
  const micTrack = (room: Room | null) => room?.localParticipant.getTrackPublication(SRC.Microphone)?.track;
  const applyPtt = useCallback(async (room: Room) => {
    const p = ptt.current, t = micTrack(room);
    const on = p.mode === "ptt";
    tellPtt(room, on && !p.blocked);
    if (!t) return;
    if (on) { if (!p.held || p.blocked) await t.mute(); else await t.unmute(); }
    else await t.unmute();
  }, []);

  useEffect(() => {
    const p = ptt.current;
    const live = () => p.mode === "ptt" && !!roomRef.current;
    const press = () => {
      const room = roomRef.current;
      if (!live() || !room || p.blocked) return;
      if (p.release) { clearTimeout(p.release); p.release = 0; }
      if (p.held) return;
      p.held = true; setTalking(true);
      void micTrack(room)?.unmute();
    };
    const letGo = () => {
      if (!p.held) return;
      p.held = false;
      // a short tail so the last word isn't clipped
      p.release = setTimeout(() => {
        p.release = 0; setTalking(false);
        if (p.mode === "ptt" && !p.held) void micTrack(roomRef.current)?.mute();
      }, 200);
    };
    pttFns.current.press = press; pttFns.current.letGo = letGo;
    const isKey = (e: KeyboardEvent) => p.key.kind === "key" && e.code === p.key.code;
    const isBtn = (e: MouseEvent) => p.key.kind === "mouse" && e.button === p.key.button;
    const kd = (e: KeyboardEvent) => { if (!isKey(e) || e.repeat || typing(e.target) || !live()) return; e.preventDefault(); press(); };
    const ku = (e: KeyboardEvent) => { if (isKey(e)) letGo(); };
    // Side mouse buttons would otherwise go back/forward in the browser; the right one would open a menu.
    const md = (e: MouseEvent) => { if (isBtn(e) && live()) { e.preventDefault(); press(); } };
    const mu = (e: MouseEvent) => { if (isBtn(e)) { if (live()) e.preventDefault(); letGo(); } };
    const stop = (e: MouseEvent) => { if (isBtn(e) && live()) e.preventDefault(); };
    const blur = () => letGo();   // the key-up would never come once the window loses focus
    addEventListener("keydown", kd); addEventListener("keyup", ku);
    addEventListener("mousedown", md, true); addEventListener("mouseup", mu, true);
    addEventListener("auxclick", stop, true); addEventListener("contextmenu", stop, true); addEventListener("blur", blur);
    return () => {
      removeEventListener("keydown", kd); removeEventListener("keyup", ku);
      removeEventListener("mousedown", md, true); removeEventListener("mouseup", mu, true);
      removeEventListener("auxclick", stop, true); removeEventListener("contextmenu", stop, true); removeEventListener("blur", blur);
    };
  }, []);

  const setTalkMode = useCallback((m: TalkMode) => {
    const p = ptt.current;
    p.mode = m; p.blocked = false; p.held = false;
    if (p.release) { clearTimeout(p.release); p.release = 0; }
    saveMode(m); setTalkModeState(m); setTalking(false);
    pttFns.current.sendKey();   // the desktop app listens only while push to talk is on
    const room = roomRef.current;
    if (room) void applyPtt(room).then(sync);
  }, [applyPtt]); // eslint-disable-line react-hooks/exhaustive-deps

  const setPttKey = useCallback((k: PttKey) => { ptt.current.key = k; saveKey(k); setPttKeyState(k); pttFns.current.sendKey(); }, []);

  // The push-to-talk helper (a small Windows tray program, helper/ in the repo): a browser can't hear keys
  // while a game is in front, the helper can. While push to talk is on, we keep a connection to it on this
  // computer, tell it our key, and it says "down"/"up". Not running: we quietly try again now and then.
  // Closing or reloading the page: leave the call properly, so LiveKit drops you at once (not after its timeout)
  // and you don't show up in voice twice after a reload.
  useEffect(() => {
    const bye = () => { const r = roomRef.current; if (r) void r.disconnect(); };
    addEventListener("pagehide", bye);
    return () => removeEventListener("pagehide", bye);
  }, []);

  // The desktop app's tray icon shows a green dot while you're in a call.
  useEffect(() => { desktop()?.setInCall(channelId !== null); }, [channelId]);

  // In the BBASHI Chat desktop app, the app itself hears the key in games: no helper needed.
  useEffect(() => {
    const d = desktop();
    if (!d) return;
    const sendKey = () => d.setPttKey(ptt.current.mode === "ptt" ? ptt.current.key : null);
    pttFns.current.sendKey = sendKey;
    sendKey(); setHelper(true);
    const off = d.onPtt((down) => { if (ptt.current.mode !== "ptt") return; if (down) pttFns.current.press(); else pttFns.current.letGo(); });
    return () => { off(); d.setPttKey(null); };
  }, []);

  useEffect(() => {
    if (desktop()) return;   // the desktop app does this itself (above)
    let ws: WebSocket | null = null, stopped = false, fails = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sendKey = () => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ key: ptt.current.key })); };
    pttFns.current.sendKey = sendKey;
    const later = (ms: number) => { clearTimeout(timer); if (!stopped) timer = setTimeout(connect, ms); };
    function connect() {
      if (ptt.current.mode !== "ptt") return later(3000);
      try { ws = new WebSocket("ws://127.0.0.1:47823/ptt"); } catch { return later(30000); }
      ws.onopen = () => { fails = 0; setHelper(true); sendKey(); };
      ws.onmessage = (e) => {
        try { const m = JSON.parse(String(e.data)); if (m.t === "down") pttFns.current.press(); else if (m.t === "up") pttFns.current.letGo(); } catch {}
      };
      ws.onclose = () => { ws = null; setHelper(false); fails++; later(Math.min(30000, 3000 * fails)); };
    }
    connect();
    return () => { stopped = true; clearTimeout(timer); ws?.close(); };
  }, []);

  // Your screen share: what the browser captures, and how it is sent. The sharpness you picked (720p unless you chose
  // more; data saver keeps it at 720p): sizes, 30 fps, and bitrates about what Discord uses (games in motion look
  // the same with more; it only costs upload and data).
  const sharePreset = () => {
    const q = saver.current ? "720" : loadShareQuality();
    return { q, ...(q === "max" ? { width: 0, height: 0, frameRate: 30, bitrate: 6_000_000 }
      : q === "1440" ? { width: 2560, height: 1440, frameRate: 30, bitrate: 4_500_000 }
      : q === "1080" ? { width: 1920, height: 1080, frameRate: 30, bitrate: 3_000_000 }
      : { width: 1280, height: 720, frameRate: 30, bitrate: 1_500_000 }) };
  };
  const shareCapture = (kind: ShareKind) => {
    const p = sharePreset();
    return {
      // Made for games: the encoder keeps motion smooth rather than text sharp.
      // The picker opens on the kind picked: a window (pick the game) or the entire screen (with sound).
      audio: true, contentHint: "motion",
      // Max = 0 x 0, which LiveKit reads as "the screen's own size" (left out, it quietly caps at 1080p)
      resolution: { width: p.width, height: p.height, frameRate: p.frameRate },
      video: { displaySurface: kind === "screen" ? "monitor" : "window" },
      selfBrowserSurface: "exclude", surfaceSwitching: "include", systemAudio: "include",
    } as const;
  };
  const shareSend = () => {
    const p = sharePreset();
    return {
      screenShareEncoding: { maxBitrate: p.bitrate, maxFramerate: p.frameRate },
      // When the line or the computer can't keep up, go a bit softer rather than drop frames: LiveKit's
      // default for screens keeps every pixel and lets the frame rate fall, which looks like a frozen share.
      degradationPreference: "maintain-framerate" as const,
      // A softer copy for friends on data saver or a weak line (only made while someone watches it). Always 30 fps:
      // when a line can't take every screen at full quality, LiveKit gives some screens this copy, and at 15 fps the
      // second screen in a call looked choppy next to the first. Softer but smooth is better for games.
      screenShareSimulcastLayers: [p.q === "720" ? new lk!.VideoPreset(854, 480, 700_000, 30) : new lk!.VideoPreset(1280, 720, 1_300_000, 30)],
    };
  };
  // Your camera: the one you picked; data saver sends it at 360p at most (two sizes instead of three).
  // Starting the camera; the saved one can't be opened (unplugged since): forget it and take the default.
  const camOn = async (room: Room, id: string) => {
    try { await room.localParticipant.setCameraEnabled(true, ...camArgs(id)); }
    catch (e) {
      if (!id || (e as Error)?.name === "NotAllowedError") throw e;
      save("lvc:camera", ""); save("lvc:camera:name", ""); setCamId("");
      room.options.videoCaptureDefaults = { ...room.options.videoCaptureDefaults, deviceId: undefined };
      await room.localParticipant.setCameraEnabled(true, ...camArgs(""));
    }
  };
  const camArgs = (camId: string) => [
    { ...(camId ? { deviceId: { exact: camId } } : {}), ...(saver.current ? { resolution: lk!.VideoPresets.h360.resolution } : {}) },
    saver.current ? { videoEncoding: lk!.VideoPresets.h360.encoding, videoSimulcastLayers: [lk!.VideoPresets.h180] } : undefined,
  ] as const;

  /** Your mic into the call, with the sensitivity gate and push to talk. On joining, or later when someone who came in
   *  with the mic off switches it on. */
  const startMic = async (room: Room) => {
    setOnlyFor(null);   // talking now: a normal voice call
    try {
      // the saved mic can't be opened (unplugged since): forget it and take the default
      await room.localParticipant.setMicrophoneEnabled(true).catch(async (e) => {
        if (!load("lvc:mic") || (e as Error)?.name === "NotAllowedError") throw e;
        save("lvc:mic", ""); save("lvc:mic:name", ""); setMicId("");
        room.options.audioCaptureDefaults = { ...room.options.audioCaptureDefaults, deviceId: undefined };
        await room.localParticipant.setMicrophoneEnabled(true);
      });
      // the sensitivity gate rides on the mic track (LiveKit keeps it across mic switches)
      const mt = micTrack(room) as (LocalAudioTrack | undefined);
      // the menu shows the mic really in use (it can differ from the saved pick when that one is gone)
      const used = mt?.getSourceTrackSettings().deviceId;
      if (used && load("lvc:mic") && used !== load("lvc:mic")) setMicId(used);
      if (mt && !gate.current) { gate.current = makeGate(loadSensitivity(), loadNoise()); await mt.setProcessor(gate.current).catch(() => { gate.current = null; }); }
      if (ptt.current.mode === "ptt") { ptt.current.blocked = false; await applyPtt(room); }
    } catch { setError("No microphone (or it was blocked): you can still listen."); }
  };

  const join = useCallback(async (id: number, opts: JoinOpts = {}) => {
    // Sharing straight away: ask for the screen first, while the click still counts (browsers only open the
    // picker right after a click), then join and send it.
    let screen: LocalTrack[] | null = null;
    if (opts.then === "screen") {
      const L0 = await loadLK();
      try { screen = await L0.createLocalScreenTracks(shareCapture("window")); }
      catch (e) { if (!shareCancelled(e)) setError("Couldn't share the screen."); return; }
    }
    if (roomRef.current) await leave();
    await matchSavedDevices();
    setMicId(load("lvc:mic")); setSpeakerId(load("lvc:speaker")); setCamId(load("lvc:camera"));
    setError(""); setChannelId(id); setState("connecting");
    setOnlyFor(opts.mic === false ? opts.then ?? "watch" : null);
    const L = await loadLK();
    const room = new L.Room({
      adaptiveStream: true,   // only receive video at the size it is shown
      dynacast: true,         // don't send layers nobody watches
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true,
        // exact, not ideal: Chrome treats "ideal" as a mere wish and often takes the default mic instead (the saved
        // pick then only worked after choosing it again in Settings). matchSavedDevices made sure it still exists.
        ...(load("lvc:mic") ? { deviceId: { exact: load("lvc:mic") } } : {}) },
      ...(load("lvc:speaker") ? { audioOutput: { deviceId: load("lvc:speaker") } } : {}),
      // Cameras: 960x540 at most, sent in three sizes; each viewer gets only the size its tile shows.
      videoCaptureDefaults: { resolution: lk!.VideoPresets.h540.resolution, ...(load("lvc:camera") ? { deviceId: { exact: load("lvc:camera") } } : {}) },
      // screens also go out as a 720p layer, so a viewer on data saver can take that one
      // H.264: the graphics chip encodes and decodes it on almost every Mac and PC (like Discord), instead of the
      // processor doing VP8 by itself, which is what made shares heavy.
      publishDefaults: { videoCodec: "h264", dtx: true, red: true, screenShareEncoding: lk!.ScreenSharePresets.h1080fps30.encoding, screenShareSimulcastLayers: [lk!.ScreenSharePresets.h720fps15],
        videoEncoding: lk!.VideoPresets.h540.encoding, videoSimulcastLayers: [lk!.VideoPresets.h180, lk!.VideoPresets.h360] },
    });
    roomRef.current = room;
    if (process.env.NODE_ENV !== "production") (window as unknown as { __room: Room }).__room = room; // for tests
    const attachAudio = (t: RemoteTrack) => {
      if (t.kind !== KIND.Audio) return;
      const el = t.attach();
      el.muted = deafRef.current;
      const out = load("lvc:speaker");
      if (out) void (el as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> }).setSinkId?.(out).catch(() => {});
      audioBox.current?.appendChild(el);
    };
    room
      .on(L.RoomEvent.TrackSubscribed, (t, pub, p) => { attachAudio(t); applyVolume(p); applyQuality(pub as RemoteTrackPublication); sync(); })
      .on(L.RoomEvent.TrackUnsubscribed, (t) => { t.detach().forEach((el) => el.remove()); sync(); })
      .on(L.RoomEvent.ParticipantConnected, (p) => { sync(); ding("join"); void overlayNote("join", p.name || p.identity); })
      .on(L.RoomEvent.ParticipantDisconnected, (p) => { sync(); ding("leave"); void overlayNote("leave", p.name || p.identity); })
      .on(L.RoomEvent.TrackMuted, (_t, p) => { sync(); if (p === room.localParticipant) told(); })
      .on(L.RoomEvent.TrackUnmuted, (_t, p) => { sync(); if (p === room.localParticipant) told(); })
      .on(L.RoomEvent.TrackPublished, (pub, p) => { applyHeard(); sync(); if (pub.source === SRC.ScreenShare) void overlayNote("share", p.name || p.identity); }).on(L.RoomEvent.TrackUnpublished, sync)
      .on(L.RoomEvent.LocalTrackPublished, () => { sync(); told(); })
      .on(L.RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => {
        if (pub.source === SRC.ScreenShare && !pub.trackName.startsWith(EXTRA)) setShareNote("");
        sync(); told();
        // came in only to share or show the camera, and now nothing is going out: leave the call too
        const o = onlyRef.current, lp = room.localParticipant;
        if ((o === "screen" || o === "camera") && !lp.getTrackPublication(SRC.ScreenShare) && !lp.getTrackPublication(SRC.Camera)?.track && !micTrack(room))
          setTimeout(() => { if (roomRef.current === room && onlyRef.current === o) void leaveRef.current(); }, 0);
      })
      .on(L.RoomEvent.TrackSubscriptionStatusChanged, sync).on(L.RoomEvent.ParticipantAttributesChanged, sync)
      .on(L.RoomEvent.MediaDevicesChanged, refreshDevices)
      .on(L.RoomEvent.ActiveSpeakersChanged, sync)
      .on(L.RoomEvent.ConnectionStateChanged, (s) => {
        if (roomRef.current !== room) return;
        if (s === L.ConnectionState.Connected) setState("connected");
        else if (s === L.ConnectionState.Reconnecting || s === L.ConnectionState.SignalReconnecting) setState("reconnecting");
      })
      .on(L.RoomEvent.Disconnected, () => { if (roomRef.current === room) reset(); });
    try {
      const r = await fetch("/api/voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ channelId: id, recording: opts.recording }) });
      if (r.status === 409) {   // being recorded: ask first
        const { recording } = await r.json();
        screen?.forEach((t) => t.stop());
        if (roomRef.current === room) reset();
        setRecAsk({ channel: id, opts: { mic: opts.mic, then: opts.then }, rec: recording });
        await room.disconnect();
        return;
      }
      if (!r.ok) throw new Error(await r.text());
      const { url, token } = await r.json();
      await room.connect(url, token);
      if (roomRef.current !== room) { await room.disconnect(); return; }
      await room.startAudio();
      if (opts.mic !== false) await startMic(room);
      if (screen) {
        const pub = shareSend();
        for (const t of screen) await room.localParticipant.publishTrack(t, t.kind === KIND.Video ? pub : {});
      }
      if (opts.then === "camera") {
        await camOn(room, load("lvc:camera")).catch((e) =>
          setError((e as Error).name === "NotAllowedError" ? "The camera is blocked: allow it in the browser's site settings." : "Couldn't start the camera."));
      }
      sync(); told(); ding("join");
      void refreshDevices();   // names show once the browser has allowed the mic
    } catch (e) {
      screen?.forEach((t) => t.stop());
      if (roomRef.current === room) { reset(); setError(`Couldn't join voice: ${(e as Error).message || "network problem"}`); }
      await room.disconnect();
    }
  }, [leave, reset, sync, refreshDevices]); // eslint-disable-line react-hooks/exhaustive-deps

  const setMic = useCallback(async (id: string) => {
    setMicId(id); void saveDevice("lvc:mic", "audioinput", id);
    try { await roomRef.current?.switchActiveDevice("audioinput", id); }
    catch { setError("Couldn't switch to that microphone."); }
  }, []);

  const setSpeaker = useCallback(async (id: string) => {
    setSpeakerId(id); void saveDevice("lvc:speaker", "audiooutput", id);
    try {
      if (roomRef.current) await roomRef.current.switchActiveDevice("audiooutput", id);
      // also the elements we attached ourselves
      await Promise.all([...(audioBox.current?.querySelectorAll("audio") ?? [])].map((a) =>
        (a as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }).setSinkId?.(id)));
      await (boostCtx as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null)?.setSinkId?.(id === "default" ? "" : id);
    } catch { setError("Couldn't switch to that speaker."); }
  }, []);

  const setCam = useCallback(async (id: string) => {
    setCamId(id); void saveDevice("lvc:camera", "videoinput", id);
    try { await roomRef.current?.switchActiveDevice("videoinput", id); }
    catch { setError("Couldn't switch to that camera."); }
  }, []);

  const camBusy = useRef(false), shareBusy = useRef(false);
  const toggleCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    if (camBusy.current) return;   // a second click while the camera starts or stops would race it
    camBusy.current = true;
    try {
      if (camera) {
        // Stopping takes the camera off the call altogether (not just paused): friends then see your picture
        // go away at once, and the next start is a fresh camera instead of a restarted one that can stay frozen.
        const pub = room.localParticipant.getTrackPublication(SRC.Camera);
        if (pub?.track) await room.localParticipant.unpublishTrack(pub.track as LocalTrack, true);
        else await room.localParticipant.setCameraEnabled(false);
        sync(); return;
      }
      await camOn(room, camId);
      if (!camera) void refreshDevices();   // camera names show once it is allowed
    } catch (e) {
      setError((e as Error).name === "NotAllowedError" ? "The camera is blocked: allow it in the browser's site settings." : "Couldn't start the camera.");
    } finally { camBusy.current = false; }
    sync();
  }, [camera, camId, sync, refreshDevices]);

  const micLevel = useCallback(() => gate.current?.level() ?? roomRef.current?.localParticipant.audioLevel ?? 0, []);
  const micOpen = useCallback(() => gate.current?.open() ?? true, []);
  const setSensitivity = useCallback((v: number) => { setSensState(v); saveSensitivity(v); gate.current?.setSensitivity(v); }, []);

  // How loud you hear each person: by name, kept on this device, applied to their voice and their screen's sound.
  const applyVolume = useCallback((p: Participant) => {
    if (p.isLocal) return;
    const r = p as RemoteParticipant;
    const x = volRef.current[p.name || p.identity];
    for (const pub of r.audioTrackPublications.values()) {
      const t = pub.track as RemoteAudioTrack | undefined;
      if (!t) continue;
      const v = Math.min(2, Math.max(0, x ? (x.m ? 0 : pub.source === SRC.ScreenShareAudio ? x.s ?? 1 : x.v) : 1));
      if (v > 1) {
        const c = boost();
        if (deafRef.current) void c.suspend(); else void c.resume().catch(() => {});
        t.setAudioContext(c);   // first: an element refuses a volume above 1
        t.setVolume(v);
      } else {
        t.setVolume(v);         // first: leaving the context puts this volume back on its elements
        t.setAudioContext(undefined);
        for (const el of t.attachedElements) el.muted = deafRef.current;
      }
    }
  }, []);
  const setVolumeOf = useCallback((name: string, x: PersonVolume) => {
    const next = { ...volRef.current };
    if (x.v === 1 && !x.m && (x.s ?? 1) === 1) delete next[name]; else next[name] = x;
    volRef.current = next; setVolumes(next);
    try { localStorage.setItem("lvc:vols", JSON.stringify(next)); } catch {}
    const room = roomRef.current;
    if (room) for (const p of room.remoteParticipants.values()) if ((p.name || p.identity) === name) applyVolume(p);
  }, [applyVolume]);

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    if (!micTrack(room)) { await startMic(room); sync(); told(); return; }   // came in with the mic off
    if (ptt.current.mode === "ptt") {   // push to talk: the button switches the key off (and on again)
      ptt.current.blocked = !ptt.current.blocked;
      await applyPtt(room); sync(); return;
    }
    try { await room.localParticipant.setMicrophoneEnabled(muted); }
    catch { setError("Couldn't use the microphone: check the browser's permission."); }
    sync();
  }, [muted, sync, applyPtt]);

  const toggleDeafen = useCallback(() => {
    const d = !deafRef.current;
    deafRef.current = d;
    setDeafened(d);
    audioBox.current?.querySelectorAll("audio").forEach((a) => { a.muted = d; });
    if (boostCtx) void (d ? boostCtx.suspend() : boostCtx.resume().catch(() => {}));
  }, []);

  const [shareNote, setShareNote] = useState<"" | ShareKind>("");
  const startShare = useCallback(async (room: Room, kind: ShareKind) => {
    await room.localParticipant.setScreenShareEnabled(true, shareCapture(kind), shareSend());
    // The browser decides whether sound comes along; tell the sharer when it didn't.
    const withSound = !!room.localParticipant.getTrackPublication(SRC.ScreenShareAudio);
    setShareNote(withSound || !room.localParticipant.getTrackPublication(SRC.ScreenShare) ? "" : kind);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Everything you share stops: LiveKit's own share and every extra one, with their sound.
  const stopAll = async (room: Room) => {
    setShareNote("");
    for (const pub of [...room.localParticipant.trackPublications.values()])
      if ((pub.source === SRC.ScreenShare || pub.source === SRC.ScreenShareAudio) && pub.track) await room.localParticipant.unpublishTrack(pub.track as LocalTrack, true);
  };
  // Another screen or window next to the one already going out (two monitors: both). It brings the computer's sound only
  // when nothing shared has sound yet, so it is never heard twice.
  const shareExtra = async (room: Room, kind: ShareKind) => {
    const lp = room.localParticipant;
    const tracks = await lk!.createLocalScreenTracks({ ...shareCapture(kind), audio: !lp.getTrackPublication(SRC.ScreenShareAudio) });
    const name = EXTRA + Date.now().toString(36);
    for (const t of tracks) {
      if (t.kind === "video") await lp.publishTrack(t, { source: SRC.ScreenShare, name, ...shareSend() });
      else await lp.publishTrack(t, { source: SRC.ScreenShareAudio, name: name + ":a" });
    }
  };
  const addShare = useCallback(async (kind: ShareKind) => {
    const room = roomRef.current;
    if (!room) return;
    const lp = room.localParticipant;
    if (!lp.getTrackPublication(SRC.ScreenShare)) return toggleShare(kind);   // the first share: the usual way
    if (screenPubs(lp).length >= 4) { setError("Four screens at once is the most."); return; }
    for (let i = 0; shareBusy.current && i < 50; i++) await new Promise((r) => setTimeout(r, 100));   // a sharpness change still finishing
    if (shareBusy.current) return;
    shareBusy.current = true;
    try { await shareExtra(room, kind); } catch (e) {
      if (!shareCancelled(e)) setError("Couldn't share another screen.");
    } finally { shareBusy.current = false; }
    sync();
  }, [sync]); // eslint-disable-line react-hooks/exhaustive-deps
  // Stop one share (with its own sound), or all of them.
  const stopShare = useCallback(async (id?: string) => {
    const room = roomRef.current;
    if (!room) return;
    const lp = room.localParticipant;
    try {
      if (!id) await stopAll(room);
      else {
        const pub = screenPubs(lp).find((x) => lp.identity + "|" + x.trackSid === id);
        if (pub?.track) {
          const snd = soundOf(lp, pub);
          if (snd?.track) await lp.unpublishTrack(snd.track as LocalTrack, true);
          await lp.unpublishTrack(pub.track as LocalTrack, true);
          if (!pub.trackName.startsWith(EXTRA)) setShareNote("");
        }
      }
    } catch { setError("Couldn't stop sharing."); }
    sync();
  }, [sync]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleShare = useCallback(async (kind: ShareKind = "window") => {
    const room = roomRef.current;
    if (!room || shareBusy.current) return;
    shareBusy.current = true;
    try {
      if (sharing) await stopAll(room);
      else await startShare(room, kind);
    } catch (e) {
      if (!shareCancelled(e)) setError("Couldn't share the screen.");
    } finally { shareBusy.current = false; }
    sync();
  }, [sharing, sync, startShare]);

  // Sharpness changed while sharing: the same picture (no new chooser) is captured at the new size and sent again
  // with the new settings; friends see a short blink.
  useEffect(() => {
    const apply = async () => {
      const room = roomRef.current;
      if (!room || shareBusy.current || !room.localParticipant.getTrackPublication(SRC.ScreenShare)) return;
      shareBusy.current = true;
      try {
       for (const pub of screenPubs(room.localParticipant)) {
        const track = pub.track as LocalTrack | undefined;
        if (!track) continue;
        const p = sharePreset();
        // the same way LiveKit asks when the share starts (Safari wants a limit, the others a wish)
        const k = /^((?!chrome|android).)*safari/i.test(navigator.userAgent) ? "max" : "ideal";
        const mt = track.mediaStreamTrack, full = mt.getCapabilities?.() ?? {};   // Max: the screen's own size
        const w = p.width || (full.width?.max ?? 0), h = p.height || (full.height?.max ?? 0);
        await mt.applyConstraints(w && h ? { width: { [k]: w }, height: { [k]: h }, frameRate: p.frameRate } : { frameRate: p.frameRate }).catch(() => {});
        await room.localParticipant.unpublishTrack(track, false);
        await room.localParticipant.publishTrack(track, { source: SRC.ScreenShare, name: pub.trackName, ...shareSend() });
       }
      } catch { setError("Couldn't change the sharpness; stop and share again."); }
      finally { shareBusy.current = false; }
      sync();
    };
    const on = () => void apply();
    addEventListener("lvc:shareQ", on);
    return () => removeEventListener("lvc:shareQ", on);
  }, [sync]); // eslint-disable-line react-hooks/exhaustive-deps

  const reshareWithSound = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    setShareNote("");
    try {
      // just the first share again (any other screens keep going)
      const first = screenPubs(room.localParticipant).find((x) => !x.trackName.startsWith(EXTRA));
      if (first?.track) await room.localParticipant.unpublishTrack(first.track as LocalTrack, true);
      // other screens still going: this one comes back as another of them (LiveKit's own share would think it is on)
      if (room.localParticipant.getTrackPublication(SRC.ScreenShare)) await shareExtra(room, "screen");
      else await startShare(room, "screen");
    } catch (e) {
      if (!shareCancelled(e)) setError("Couldn't share the screen.");
    }
    sync();
  }, [sync, startShare]);
  const dismissShareNote = useCallback(() => setShareNote(""), []);

  const [noise, setNoiseState] = useState(true);
  useEffect(() => { setNoiseState(loadNoise()); }, []);
  const setNoise = useCallback((on: boolean) => { saveNoise(on); setNoiseState(on); gate.current?.setNoise(on); }, []);

  const setDataSaver = useCallback((on: boolean) => {
    saver.current = on; save("lvc:saver", on ? "1" : ""); setSaverState(on);
    roomRef.current?.remoteParticipants.forEach((p) => p.trackPublications.forEach((pub) => applyQuality(pub)));
  }, []);

  return { onlyFor, noise, setNoise, dataSaver, setDataSaver, channelId, state, people, screens, muted, deafened, sharing, camera, error, canShare, join, leave, toggleMute, toggleDeafen, toggleShare, addShare, stopShare, myShares, shareNote, dismissShareNote, reshareWithSound, talkMode, setTalkMode, pttKey, setPttKey, talking, helper,
    toggleCamera, cameras, camId, setCam, mics, speakers, micId, speakerId, canPickSpeaker, setMic, setSpeaker, refreshDevices, micLevel,
    sensitivity, setSensitivity, micOpen, volumes, setVolumeOf, screenSoundOn: soundOn, setScreenSound, setScreenHidden,
    recAsk, answerRec: (yes: boolean) => { const a = recAsk; setRecAsk(null); if (yes && a) void join(a.channel, { ...a.opts, recording: a.rec.id }); } };
}
type JoinOpts = { mic?: boolean; then?: "screen" | "camera"; recording?: number };
