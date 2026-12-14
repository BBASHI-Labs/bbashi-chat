// Who this site is and who runs it: settings, so anyone can run it under their own name (SITE_* in the environment),
// and its own look, which the site owner sets in Settings > This chat (lib/sitelook.ts; its name wins over SITE_NAME).
// Always call site() while rendering or answering, never at import: on the server it reads the environment and the saved
// look, in the browser what the root layout put on the page (window.__site).
export type SiteLook = {
  name: string;       // "" = SITE_NAME
  welcome: string;    // the line on the way in ("" = the usual one)
  accent: string;     // the colour theme for people who haven't picked their own ("" = plain)
  logo: number;       // 0 = the standard mark; else changes with every new picture (in its address)
  people: "animals" | "initials";   // what people without a picture get
  ink: boolean;       // the logo is one colour on nothing: drawn in the text colour, so it works in light and dark
};
export type Site = SiteLook & {
  operator: string;   // SITE_OPERATOR: the person or company running this server ("" = "the site owner")
  place: string;      // SITE_PLACE: where they are, e.g. "Chur, Switzerland"
  contact: string;    // SITE_CONTACT: an email address for questions and reports
  homepage: string;   // SITE_HOMEPAGE: their website, linked from About
  scribe: boolean;    // recordings are also written down (a Scriberr is connected, see lib/recorder.ts)
};

/** The software itself, whoever runs it. Always named on the Credits page and in About. */
export const PROJECT = { name: "BBASHI Chat", maker: "BBASHI Labs", support: "https://ko-fi.com/bbashilabs", repo: "BBASHI-Labs/bbashi-chat" };
export const WELCOME = "Talk, share screens and chat with your friends.";
export const NO_LOOK: SiteLook = { name: "", welcome: "", accent: "", logo: 0, ink: false, people: "animals" };

export function site(): Site {
  if (typeof window !== "undefined") return (window as unknown as { __site?: Site }).__site ?? { ...NO_LOOK, name: PROJECT.name, operator: "", place: "", contact: "", homepage: "", scribe: false };
  const e = process.env, look = (globalThis as unknown as { __lvcLook?: SiteLook }).__lvcLook ?? NO_LOOK;
  const web = e.SITE_HOMEPAGE?.trim() ?? "";
  return { ...look, name: look.name || e.SITE_NAME?.trim() || PROJECT.name, operator: e.SITE_OPERATOR?.trim() ?? "", place: e.SITE_PLACE?.trim() ?? "",
    contact: e.SITE_CONTACT?.trim() ?? "", homepage: /^https?:\/\//.test(web) ? web : "",
    scribe: !!e.SCRIBERR_URL && !!e.SCRIBERR_API_KEY };
}

export const logoUrl = (v: number) => `/api/look?what=logo&v=${v}`;
/** The small square picture (browser tab, phone, notifications). */
export const iconUrl = (s: Site) => (s.logo ? `/api/look?what=icon&v=${s.logo}` : "/icon-192.png");

/** For the root layout: hands the settings to the page before anything runs. */
export const siteScript = () => `window.__site=${JSON.stringify(site()).replace(/</g, "\\u003c")}`;
