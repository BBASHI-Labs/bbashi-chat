// The privacy page, the terms and the house rules are files, so whoever runs the site can write their own:
// privacy.html, terms.html and rules.md in SITE_DIR (default <data>/site). Without one, ours from content/ is used.
// {{name}} {{operator}} {{place}} {{contact}} {{homepage}} are filled in (lib/site.ts);
// {{#contact}}…{{/contact}} is kept only when that setting is there, {{^contact}}…{{/contact}} only when it isn't.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { site } from "./site";

const own = () => process.env.SITE_DIR || path.join(process.env.DATA_DIR || "./data", "site");
const load = (f: string) => readFile(path.resolve(/* turbopackIgnore: true */ own(), f), "utf8")
  .catch(() => readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "content", f), "utf8")).catch(() => "");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function legalHtml(page: "privacy" | "terms"): Promise<string> {
  const v = site() as unknown as Record<string, string>;
  let t = (await load(`${page}.html`)).replace(/<!--[\s\S]*?-->\s*/g, "");
  const part = /\{\{([#^])(\w+)\}\}([\s\S]*?)\{\{\/\2\}\}/g;
  // again for the parts inside parts
  for (let i = 0; i < 5 && t.search(part) >= 0; i++) t = t.replace(part, (_, k: string, n: string, inner: string) => ((k === "#") === !!v[n] ? inner : ""));
  return t.replace(/\{\{(\w+)\}\}/g, (_, n: string) => esc(v[n] ?? ""));
}

/** The house rules: the lines starting with "- ". */
export async function houseRules(): Promise<string[]> {
  return (await load("rules.md")).split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2).trim());
}
