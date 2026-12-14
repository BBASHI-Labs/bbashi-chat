// The site's own look (name, logo, colour, welcome line), set by the site owner in Settings > This chat and kept in the
// database. Loaded at server start (instrumentation.ts) and by the root layout into globalThis, where site() reads it:
// lib/site.ts is also part of the page, so it can't open the database itself.
import { db } from "./db";
import { NO_LOOK, type SiteLook } from "./site";

const g = globalThis as unknown as { __lvcLook?: SiteLook };
export const ACCENT_IDS = ["", "blue", "green", "purple", "pink", "orange", "teal"];
export type Pic = { type: string; data: Uint8Array };

const table = () => { const d = db(); d.exec("CREATE TABLE IF NOT EXISTS site_look (id INTEGER PRIMARY KEY CHECK (id = 1), look TEXT NOT NULL, logo BLOB, logo_type TEXT, icon BLOB, icon_type TEXT)"); return d; };

export function loadLook(): SiteLook {
  if (g.__lvcLook) return g.__lvcLook;
  const r = table().prepare("SELECT look FROM site_look WHERE id = 1").get() as { look: string } | undefined;
  return (g.__lvcLook = { ...NO_LOOK, ...(r ? JSON.parse(r.look) : {}) });
}

/** pics: undefined = leave the logo as it is, null = back to the standard one. */
export function saveLook(v: Pick<SiteLook, "name" | "welcome" | "accent" | "people">, pics?: { logo: Pic; icon: Pic; ink: boolean } | null): SiteLook {
  const old = loadLook();
  const look: SiteLook = { ...old, ...v, ...(pics === undefined ? {} : pics ? { logo: Math.max(Date.now(), old.logo + 1), ink: pics.ink } : { logo: 0, ink: false }) };
  const d = table();
  d.prepare("INSERT INTO site_look (id, look) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET look = excluded.look").run(JSON.stringify(look));
  if (pics !== undefined) d.prepare("UPDATE site_look SET logo = ?, logo_type = ?, icon = ?, icon_type = ? WHERE id = 1")
    .run(pics?.logo.data ?? null, pics?.logo.type ?? null, pics?.icon.data ?? null, pics?.icon.type ?? null);
  return (g.__lvcLook = look);
}

export function sitePic(what: "logo" | "icon"): Pic | null {
  const r = table().prepare(`SELECT ${what} AS data, ${what}_type AS type FROM site_look WHERE id = 1`).get() as { data: Uint8Array | null; type: string | null } | undefined;
  return r?.data && r.type ? { data: r.data, type: r.type } : null;
}
