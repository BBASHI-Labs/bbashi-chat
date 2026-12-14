// Settings that follow an account to every device (lib/accounts.ts SYNCED): theme, push to talk and
// its key, mic sensitivity, sounds, per-person volumes. Device choices (mic, speakers, camera) stay here.
// On load: if the account's copy is newer than this device's last sync, take it (and reload once so
// everything picks it up); otherwise send ours. Then a light check every few seconds sends changes.
import { reloadHere } from "./reload";

const SYNCED = ["lvc:theme", "lvc:accent", "lvc:talk", "lvc:pttKey", "lvc:gate", "lvc:noise", "lvc:pops", "lvc:notify", "lvc:muteKeys", "lvc:sounds", "lvc:vols", "lvc:chatBg", "lvc:autoJoin"];
const AT = "lvc:syncAt";

function snapshot(): Record<string, string> {
  const o: Record<string, string> = {};
  try { for (const k of SYNCED) { const v = localStorage.getItem(k); if (v !== null) o[k] = v; } } catch {}
  return o;
}
const same = (a: Record<string, string>, b: Record<string, string>) => JSON.stringify(a, Object.keys(a).sort()) === JSON.stringify(b, Object.keys(b).sort());

async function push(values: Record<string, string>) {
  const r = await fetch("/api/account", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ settings: values }) });
  if (r.ok) { const { at } = await r.json(); try { localStorage.setItem(AT, String(at)); } catch {} }
}

export function startSync(): () => void {
  let last = snapshot(), stopped = false;
  (async () => {
    const j = await fetch("/api/account").then((r) => r.json()).catch(() => null);
    if (stopped || !j?.account) return;
    const server = j.settings as { values: Record<string, string>; at: number };
    let mine = 0;
    try { mine = Number(localStorage.getItem(AT) || 0); } catch {}
    if (server.at > mine) {
      const local = snapshot();
      try {
        for (const [k, v] of Object.entries(server.values)) localStorage.setItem(k, v);
        localStorage.setItem(AT, String(server.at));
      } catch {}
      if (Object.entries(server.values).some(([k, v]) => local[k] !== v)) { reloadHere(); return; }
    } else if (!same(snapshot(), server.values)) await push(snapshot());
    last = snapshot();
  })();
  const timer = setInterval(() => {
    const now = snapshot();
    if (!same(now, last)) { last = now; void push(now); }
  }, 3000);
  return () => { stopped = true; clearInterval(timer); };
}
