// Emoji, shared by the page and the server (no server-only imports here).
// - Normal emoji (😂) are drawn with Google's animated Noto emoji where one exists (/emoji/a/<code>.webp).
// - Our own emoji and stickers are written :name: in messages and drawn from /api/emoji?name=…
export const EMOJI_NAME = /^[a-z0-9_]{2,24}$/;
/** One emoji (with skin tones, ZWJ sequences, flags, keycaps), or :name:. */
export const EMOJI_RE = /(:[a-z0-9_]{2,24}:|\p{RI}\p{RI}|[#*0-9]️?⃣|\p{Extended_Pictographic}(?:️|\p{EMod})?(?:‍\p{Extended_Pictographic}(?:️|\p{EMod})?)*)/gu;

/** "😂" -> "1f602" (as Noto names its files; FE0F left out, matched both ways by the page). */
export const codeOf = (e: string) => [...e].map((c) => c.codePointAt(0)!.toString(16)).filter((c) => c !== "fe0f").join("_");
export const charsOf = (code: string) => String.fromCodePoint(...code.split("_").map((h) => parseInt(h, 16)));

/** A reaction is one emoji or one :name:. */
export function isReaction(s: string) {
  if (!s || s.length > 32) return false;
  const m = s.match(EMOJI_RE);
  return !!m && m.length === 1 && m[0] === s;
}

/** Split text into plain bits and emoji bits (odd indexes are emoji). */
export function splitEmoji(text: string): string[] { return text.split(EMOJI_RE); }

/** Only emoji (and spaces), at most 8: shown big. */
export function onlyEmoji(text: string) {
  const parts = splitEmoji(text.trim());
  if (parts.length < 2) return false;
  let n = 0;
  for (let i = 0; i < parts.length; i++) { if (i % 2) n++; else if (parts[i].trim()) return false; }
  return n <= 8;
}
