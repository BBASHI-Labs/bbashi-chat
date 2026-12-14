// Join and leave chimes for the voice channel you're in. Made with Web Audio (no sound files):
// marimba notes, going up when someone joins and down when someone leaves (Marimba, picked from mockups/sounds.html).
const KEY = "lvc:sounds";

export function loadSounds(): boolean { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } }
export function saveSounds(on: boolean) { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch {} }

let ctx: AudioContext | null = null;
let sink = "";

function audio(speaker: string): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const c = ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (speaker !== sink && c.setSinkId) { sink = speaker; void c.setSinkId(speaker === "default" ? "" : speaker).catch(() => {}); }
    return ctx;
  } catch { return null; }
}

export function chime(kind: "join" | "leave", speaker = "") {
  if (!loadSounds()) return;
  const c = audio(speaker);
  if (!c) return;
  const t0 = c.currentTime + 0.01;
  // marimba: two wooden notes (a sine with a quick 4x overtone knock); C5 → G5 to join, G5 → G4 to leave
  const [one, two, vol] = kind === "join" ? [523.25, 783.99, 0.18] : [783.99, 392, 0.16];
  wood(c, one, t0, 0.35, vol);
  wood(c, two, t0 + 0.1, 0.45, vol);
}

function wood(c: AudioContext, f: number, t: number, len: number, vol: number) {
  tone(c, "sine", f, f, t, len, vol);
  tone(c, "sine", f * 4, f * 4, t, len * 0.25, vol * 0.35);
}

function tone(c: AudioContext, type: OscillatorType, from: number, to: number, t: number, len: number, vol: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + len * 0.8);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + len + 0.02);
}
