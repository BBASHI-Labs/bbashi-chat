// Ranks (lib/ranks.ts): a little badge by a name (sleeve stripes, gold at the top two). Guests have none.
import { RANKS } from "@/lib/ranks";
export const RANK_NAMES: string[] = RANKS.map((r) => r.name);

// The rank badge: sleeve stripes. New face a small ring; then one, two, three steel stripes; then gold stripes
// with a star, and two stars at the top (Landlord). Small by a name, bigger (big) in the profile and cards.
const STRIPE = { fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
const star = (x: number, y: number, r: number) => {
  const pts = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r * 0.45 : r; return `${(x + d * Math.cos(a)).toFixed(2)},${(y + d * Math.sin(a)).toFixed(2)}`; });
  return <polygon points={pts.join(" ")} />;
};
function Shape({ rank }: { rank: number }) {
  switch (rank) {
    case 0: return <circle cx="12" cy="12" r="4" fill="none" strokeWidth="2" />;
    case 1: return <path {...STRIPE} strokeWidth="3" d="M5 14l7-5 7 5" />;
    case 2: return <g {...STRIPE} strokeWidth="3"><path d="M5 10l7-5 7 5" /><path d="M5 16.5l7-5 7 5" /></g>;
    case 3: return <g {...STRIPE} strokeWidth="2.6"><path d="M5 7l7-4.5 7 4.5" /><path d="M5 12.5l7-4.5 7 4.5" /><path d="M5 18l7-4.5 7 4.5" /></g>;
    case 4: return <><g {...STRIPE} strokeWidth="2.6"><path d="M5 13l7-4.5 7 4.5" /><path d="M5 18.5l7-4.5 7 4.5" /></g><g stroke="none">{star(12, 4.6, 4.2)}</g></>;
    default: return <><g {...STRIPE} strokeWidth="2.4"><path d="M4 15l8-5 8 5" /><path d="M4 20.5l8-5 8 5" /></g><g stroke="none">{star(7, 4.8, 3.6)}{star(17, 4.8, 3.6)}</g></>;
  }
}

export function Badge({ rank, big = false }: { rank: number | undefined; big?: boolean }) {
  if (rank === undefined) return null;
  const r = Math.max(0, Math.min(5, rank));
  return (
    <svg viewBox="0 0 24 24" className={"rank-badge" + (big ? " big" : "") + (r >= 4 ? " gold" : r === 0 ? " new" : "")}
      role="img" aria-label={`Rank: ${RANK_NAMES[r]}`}><title>{RANK_NAMES[r]}</title><Shape rank={r} /></svg>
  );
}

export const hours = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? (h >= 10 ? `${h} h` : `${h} h ${m} m`) : `${m} m`;
};
