// Look: light, dark or follow the device, and a colour theme that tints the whole app (Plain = neutral). Kept per device; applied as
// data-theme / data-accent on <html> (a tiny script in the layout sets them before the first paint).
import { site } from "@/lib/site";
export type Theme = "system" | "light" | "dark";
export const ACCENTS = [
  { id: "plain", label: "Plain", color: "#8a8a90" },
  { id: "blue", label: "Blue", color: "#5b74f8" },
  { id: "green", label: "Green", color: "#1f9d55" },
  { id: "purple", label: "Purple", color: "#8b5cf6" },
  { id: "pink", label: "Pink", color: "#d6336c" },
  { id: "orange", label: "Orange", color: "#e8590c" },
  { id: "teal", label: "Teal", color: "#0f9488" },
] as const;

const read = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };

export const getTheme = (): Theme => (["light", "dark"].includes(read("lvc:theme")) ? read("lvc:theme") as Theme : "system");
/** Their own colour, else the one the site owner chose for everyone. */
export const getAccent = () => read("lvc:accent") || site().accent || "plain";
const showAccent = (a: string) => { if (a === "plain") delete document.documentElement.dataset.accent; else document.documentElement.dataset.accent = a; };
/** After the site's own look changed: people without a colour of their own follow it. */
export const siteAccent = () => showAccent(getAccent());

export function setTheme(t: Theme) {
  write("lvc:theme", t);
  if (t === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}
export function setAccent(a: string) {
  write("lvc:accent", a);
  showAccent(a);
}

/** Backgrounds behind the chat (Profile → Look), drawn faintly in your colour. Kept like the theme (data-chatbg on <html>), synced. */
export const BACKGROUNDS = [{ id: "none", label: "Plain" }, { id: "glow", label: "Glow" }, { id: "stars", label: "Night sky" }] as const;
const KNOWN_BG = ["glow", "stars"];   // an older pick (dots, game night, …) falls back to Plain
export const getChatBg = () => (KNOWN_BG.includes(read("lvc:chatBg")) ? read("lvc:chatBg") : "none");
export function setChatBg(b: string) {
  write("lvc:chatBg", b);
  if (b === "none") delete document.documentElement.dataset.chatbg; else document.documentElement.dataset.chatbg = b;
}

/** Runs in <head> before the page paints, so there's no flash of the wrong theme. */
export const themeBootScript = `try{var t=localStorage.getItem("lvc:theme"),a=localStorage.getItem("lvc:accent")||window.__site.accent,d=document.documentElement;if(t==="light"||t==="dark")d.dataset.theme=t;if(a&&a!=="plain")d.dataset.accent=a;var b=localStorage.getItem("lvc:chatBg");if(b==="glow"||b==="stars")d.dataset.chatbg=b}catch(e){}`;
