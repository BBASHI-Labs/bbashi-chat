// The drawn pictures people have when they haven't added a photo: animals (everyone starts with one), a face you put
// together yourself, or initials. Shared by the server (hands out animals, checks choices) and the page (draws them).
// A picture is a short code: "animal:fox:2", "face:<skin>.<hair>.<style>.<extra>:2", "init:2"; the last number is the
// background. "auto:fox:2" is one that was given, not chosen: shown as initials when the site owner prefers those.
export const BACKS = ["#b4472f", "#2c6e63", "#7a3e9d", "#a87712", "#3f7f9c", "#c4643c", "#35518f", "#a83e66"];
export const SKIN = ["#f6d3bd", "#f2b8a0", "#e3b08a", "#c68e68", "#9a6544", "#65402c"];
export const HAIR = ["#1d1620", "#4a2c1c", "#8a4a24", "#c98a3a", "#e8cf8e", "#9a9aa2", "#c0408a"];
export const STYLES = ["Short", "Bob", "Long", "Curly", "Bun", "Cap", "Headscarf", "None"];
export const EXTRAS = ["Nothing", "Glasses", "Beard"];
export type Face = { s: number; h: number; t: number; x: number };
export type Look = { kind: "animal" | "face" | "init"; animal: string; face: Face; back: number; auto: boolean };

const K = "#1b1826";
const P = (f: string, d: string, x = "") => `<path fill="${f}" d="${d}" ${x}/>`;
const C = (x: number, y: number, r: number, f: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
const E = (x: number, y: number, a: number, b: number, f: string, t = "") => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${f}" ${t}/>`;
const eyes = (y = 128, d = 20, r = 6) => C(128 - d, y, r, K) + C(128 + d, y, r, K);
const line = (d: string, c = K, w = 5) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const two = (s: string) => s + `<g transform="matrix(-1 0 0 1 256 0)">${s}</g>`;
const body = (c: string) => P(c, "M40 256q6-54 60-60h56q54 6 60 60z");
const smile = (y = 158) => line(`M128 ${y - 6}v6q-8 10-17 5M128 ${y}q8 10 17 5`);
const nose = (y = 148, c = K) => P(c, `M117 ${y - 6}h22q-2 12-11 12t-11-12z`);

const ANIMALS: Record<string, () => string> = {
  fox: () => body("#e8803a") + two(P("#e8803a","M70 122 66 46l52 34z") + P("#4a2318","M79 84 76 61l19 13z")) + P("#e8803a","M60 116q10-46 68-46t68 46q-12 58-68 84-56-26-68-84z") + two(P("#fff4e6","M60 118q34 6 50 30 8 14 18 52-56-26-68-82z")) + eyes(126,27) + nose(184),
  bear: () => body("#8a5a3a") + two(C(78,80,24,"#8a5a3a") + C(78,80,12,"#c99a73")) + E(128,130,64,60,"#8a5a3a") + E(128,154,32,25,"#e3bf9c") + eyes(122,26) + nose() + smile(),
  cat: () => body("#8d93a3") + two(P("#8d93a3","M68 128 66 50l54 34z") + P("#e7a9ae","M80 88 78 69l18 12z")) + E(128,132,62,56,"#8d93a3") + P("#6d7384","M120 78h16l-8 28zM96 82l12 2 0 18zM160 82l-12 2 0 18z") + E(128,156,26,18,"#e9ebf0") + eyes(128,27) + nose(148,"#d5737c") + smile() + two(line("M84 150 54 144M84 160l-30 4",K,3)),
  dog: () => body("#e9c48c") + E(128,130,58,60,"#e9c48c") + two(P("#7c4c2c","M84 78q-38 4-38 62 2 34 22 34 18-4 20-50z")) + P("#fff6e6","M116 72h24l6 60h-36z") + E(128,156,30,24,"#fff6e6") + eyes(124,26) + nose(146) + smile(158) + P("#e0656f","M121 169h14v10q-7 10-14 0z"),
  rabbit: () => body("#efe6dc") + two(E(98,62,17,50,"#efe6dc",'transform="rotate(-8 98 62)"') + E(98,66,8,36,"#eeb0b4",'transform="rotate(-8 98 66)"')) + E(128,140,56,52,"#efe6dc") + two(C(88,158,10,"#f3c0c2")) + eyes(134,24) + nose(152,"#d5737c") + smile(162),
  panda: () => body("#25232f") + two(C(76,82,24,"#25232f")) + E(128,132,64,58,"#faf7f0") + two(E(100,128,17,21,"#25232f",'transform="rotate(25 100 128)"') + C(103,126,6,"#fff")) + nose(152) + smile(164),
  owl: () => body("#7a5a8c") + P("#7a5a8c","M66 62q30 18 62 14 32 4 62-14 8 30 4 74-6 58-66 62-60-4-66-62-4-44 4-74z") + two(C(101,122,30,"#f6ead2") + C(103,122,11,K) + C(107,118,3.5,"#fff")) + P("#f0a63a","M116 138h24l-12 24z") + line("M104 176q8 8 16 0 8 8 16 0 8 8 16 0","#d9c3e4",5),
  frog: () => body("#5fa653") + two(C(90,86,26,"#5fa653") + C(90,84,16,"#fffbe8") + C(92,85,8,K)) + E(128,140,68,50,"#5fa653") + line("M88 150q40 34 80 0") + two(C(82,152,9,"#f09a8a") + C(120,132,3,"#2f6a2b")),
  penguin: () => body("#22304a") + E(128,130,62,66,"#22304a") + two(E(106,134,27,36,"#fbf7ee")) + E(128,164,36,24,"#fbf7ee") + eyes(126,22) + P("#f2a23a","M110 142q18-12 36 0-18 22-36 0z"),
  koala: () => body("#9aa3ad") + two(C(66,104,34,"#9aa3ad") + C(66,104,19,"#e9d3d6")) + E(128,134,58,56,"#9aa3ad") + eyes(124,28) + E(128,144,15,22,"#3a3f49") + line("M112 174q16 9 32 0"),
  lion: () => body("#eab04e") + C(128,128,84,"#a8541f") + two(C(82,88,16,"#eab04e")) + E(128,134,52,52,"#eab04e") + E(128,156,27,21,"#fcebc8") + eyes(124,22) + nose(148) + smile(160),
  pig: () => body("#f0a7ac") + two(P("#e08a92","M70 104q-8-38 6-46 26 4 40 28z")) + E(128,134,60,56,"#f0a7ac") + eyes(120,28) + E(128,148,25,18,"#e08a92") + two(E(119,148,4.5,7,"#8c4650")) + line("M110 176q18 10 36 0"),
};
export const ANIMAL_NAMES = Object.keys(ANIMALS);
const GIVEN = ANIMAL_NAMES.filter((a) => a !== "pig");   // the pig is only there to choose

function drawFace(f: Face) {
  const h = HAIR[f.h], s = SKIN[f.s], k = STYLES[f.t].toLowerCase(), b = EXTRAS[f.x].toLowerCase();
  return (k === "long"?P(h,"M62 120q0-72 66-72t66 72v96H62z"):k === "bob"?P(h,"M58 122q0-78 70-78t70 78v44q-20 12-28 0H86q-8 12-28 0z"):k === "curly"?[[78,92,26],[98,68,28],[128,60,30],[158,68,28],[178,92,26],[70,122,22],[186,122,22]].map(([x, y, r]) => C(x, y, r, h)).join(""):k === "bun"?C(128,42,24,h):k === "headscarf"?P(h,"M60 132q0-84 68-84t68 84q4 56 20 92H40q16-36 20-92z"):"")+P("#fff","M40 256q6-54 60-60h56q54 6 60 60z",'opacity=".92"')+(k === "headscarf"?P(h,"M72 176h112l10 46q-66 30-132 0z"):P(s,"M106 170h44v34q-22 18-44 0z"))+E(128,130,46,54,s)
    + (b === "beard"?P(k === "headscarf"||k === "none"||k === "cap"?"#4a2c1c":h,"M82 134q4 58 46 58t46-58q-8 18-24 18h-44q-16 0-24-18z"):"")
    + (k === "short"||k === "bun"?P(h,"M80 120q-4-68 48-68t48 68q-10-30-34-36-38 8-62 36z"):k === "bob"?P(h,"M80 118q2-48 48-48t48 48q-30-4-52-30-14 24-44 30z"):k === "long"?P(h,"M80 124q0-58 48-58t48 58q-16-34-48-40-32 6-48 40z"):k === "curly"?[[92,86,16],[114,78,17],[140,78,17],[164,86,16]].map(([x, y, r]) => C(x, y, r, h)).join(""):k === "cap"?P(h,"M78 98q4-46 50-46t50 46l26 5v10H78z"):k === "headscarf"?P(h,"M78 128q2-58 50-58t50 58q-8-38-50-40-42 2-50 40z"):"")
    + C(111,130,5,K)+C(145,130,5,K)
    + (b === "glasses"?line("M95 130a16 15 0 1 0 32 0a16 15 0 1 0-32 0M129 130a16 15 0 1 0 32 0a16 15 0 1 0-32 0",K,4):"")+line(`M112 ${b === "beard"?159:155}q16 12 32 0`,b === "beard"?"#f6e2d4":K);
}

const hash = (n: string) => { let h = 7; for (const c of n.trim().toLowerCase()) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0; return (h ^ (h >>> 13)) >>> 0; };
/** The picture someone is given: from their name, but an animal few others here have. `taken`: the codes already in use. */
export function givenCode(name: string, taken: string[] = []): string {
  const h = hash(name), n = new Map<string, number>(), b = new Map<number, number>();
  for (const t of taken) { const l = readCode(t); if (l?.kind === "animal") n.set(l.animal, (n.get(l.animal) ?? 0) + 1); if (l) b.set(l.back, (b.get(l.back) ?? 0) + 1); }
  const least = <T,>(all: T[], from: number, count: (x: T) => number) => { let best = all[from % all.length]; for (let i = 1; i < all.length; i++) { const x = all[(from + i) % all.length]; if (count(x) < count(best)) best = x; } return best; };
  return `auto:${least(GIVEN, h, (a) => n.get(a) ?? 0)}:${least(BACKS.map((_, i) => i), h >>> 6, (i) => b.get(i) ?? 0)}`;
}

/** Reads a code; null when it isn't one (the server keeps nothing else). */
export function readCode(code: string): Look | null {
  const m = /^(?:(animal|auto):([a-z]+)|face:(\d)\.(\d)\.(\d)\.(\d)|(init)):(\d)$/.exec(code);
  if (!m || !BACKS[+m[8]]) return null;
  const face = m[3] === undefined ? { s: 2, h: 1, t: 0, x: 0 } : { s: +m[3], h: +m[4], t: +m[5], x: +m[6] };
  if (!SKIN[face.s] || !HAIR[face.h] || !STYLES[face.t] || !EXTRAS[face.x] || (m[2] && !ANIMAL_NAMES.includes(m[2]))) return null;
  return { kind: m[1] ? "animal" : m[7] ? "init" : "face", animal: m[2] ?? "fox", face, back: +m[8], auto: m[1] === "auto" };
}
export const writeCode = (l: Look) => `${l.kind === "animal" ? `animal:${l.animal}` : l.kind === "face" ? `face:${l.face.s}.${l.face.h}.${l.face.t}.${l.face.x}` : "init"}:${l.back}`;

export const initials = (name: string) => { const w = name.trim().split(/\s+/).filter(Boolean); return (w.length > 1 ? [w[0], w[w.length - 1]] : w).map((x) => [...x][0]).join("").toUpperCase() || "?"; };
const xml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const drawn = new Map<string, string>();
/** The picture as an address an <img> can show. */
export function draw(l: Look, name: string): string {
  const letters = l.kind === "init" ? initials(name) : "", key = writeCode(l) + letters;
  let s = drawn.get(key);
  if (!s) {
    const inside = l.kind === "animal" ? ANIMALS[l.animal]() : l.kind === "face" ? drawFace(l.face)
      : `<text x="128" y="${letters.length > 1 ? 164 : 170}" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-weight="700" font-size="${letters.length > 1 ? 100 : 120}" fill="#fff">${xml(letters)}</text>`;
    s = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${P(BACKS[l.back], "M0 0h256v256H0z")}${inside}</svg>`);
    drawn.set(key, s);
  }
  return s;
}
