// Notifications for messages while BBASHI Chat isn't what you're looking at. "Notify me" in Settings:
// everything, mentions (default: @you, @here, replies to you) or off; synced with your account (lvc:notify).
// In the desktop app: the pop-up over games (gold for a mention). In a browser: the system's notification.
import type { Message } from "@/lib/db";
import { iconUrl, site } from "@/lib/site";
import { desktop, loadPops } from "./desktop";
import { avatarOf } from "./avatars";

export type NotifyMode = "all" | "mentions" | "off";
export const loadNotify = (): NotifyMode => { try { const v = localStorage.getItem("lvc:notify"); return v === "all" || v === "off" ? v : "mentions"; } catch { return "mentions"; } };
export const saveNotify = (v: NotifyMode) => { try { localStorage.setItem("lvc:notify", v); } catch {} };

/** Ask the browser once (only after someone picks a mode that needs it). */
export async function askToNotify() {
  if (desktop() || typeof Notification === "undefined" || Notification.permission !== "default") return;
  try { await Notification.requestPermission(); } catch {}
}

export function notifyAbout(m: Message, forMe: boolean, channel: string, open: (channelId: number) => void) {
  const mode = loadNotify();
  if (mode === "off" || (mode === "mentions" && !forMe)) return;
  const words = m.text ? m.text.slice(0, 120) : m.file ? `sent ${m.file.name}` : "";
  const d = desktop();
  if (d) {   // the app: over the game (if you want those)
    if (!loadPops().mention) return;
    void (async () => {
      let avatar: string | null = null;
      const url = avatarOf(m.author);
      if (url.startsWith("data:")) avatar = url;
      else if (url) try { const b = await (await fetch(url)).blob(); avatar = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(b); }); } catch {}
      d.overlay({ text: `${m.author} in #${channel}: ${words}`, name: m.author, avatar, kind: "mention" as never });
    })();
    return;
  }
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const n = new Notification(forMe ? `${m.author} mentioned you in #${channel}` : `${m.author} in #${channel}`, { body: words, tag: `lvc-${m.channelId}`, icon: iconUrl(site()) });
    n.onclick = () => { window.focus(); open(m.channelId); n.close(); };
  } catch { /* some browsers only allow notifications from a service worker */ }
}
