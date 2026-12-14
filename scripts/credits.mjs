// Writes the credits from what is really installed. Run after adding or updating a part: npm run credits
//   credits.json (by hand: the main parts, shown at /credits)  -> CREDITS.md
//   every installed npm package's own licence + licenses/*.txt -> public/licenses.txt (site) and desktop/licenses.txt (ships with the app)
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
const read = (f) => readFileSync(f, "utf8").replace(/\r/g, "").trim();
const own = (f) => read(`licenses/${f}.txt`);
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

function packages(dir) {
  const out = [], missing = [];
  for (const [k, v] of Object.entries(JSON.parse(read(`${dir}/package-lock.json`)).packages)) {
    const at = `${dir}/${k}`;
    if (!k || v.dev || !existsSync(`${at}/package.json`)) continue;   // not installed: built for another kind of computer
    const p = JSON.parse(read(`${at}/package.json`));
    const files = readdirSync(at).filter((f) => /^(licen[sc]e|copying|notice)/i.test(f)).sort();
    const author = typeof p.author === "string" ? p.author : p.author?.name;
    let text = files.map((f) => read(`${at}/${f}`)).join("\n\n");
    // no licence file in the package: the standard text of the licence it names
    if (!text && /^MIT/.test(p.license)) text = `MIT License\n\nCopyright (c) ${author ?? `the ${p.name} authors`}\n\n${MIT}`;
    if (!text && /LGPL-3/.test(p.license)) text = `${own("lgpl-3.0")}\n\n${own("gpl-3.0")}`;
    if (!text && /Apache-2/.test(p.license)) text = own("apache-2.0");
    if (!text) missing.push(`${p.name} (${p.license})`);
    out.push({ name: p.name, license: p.license, text });
  }
  if (missing.length) { console.error("no licence text for:", missing.join(", ")); process.exit(1); }
  return out;
}

const site = [...packages("."),
  { name: "RNNoise (inside @sapphi-red/web-noise-suppressor)", license: "BSD-3-Clause", text: own("rnnoise") },
  { name: "rnnoise-wasm by Shiguredo (inside @sapphi-red/web-noise-suppressor)", license: "Apache-2.0", text: own("apache-2.0") },
  { name: "Noto Emoji Animation by Google (made smaller, every other frame) - https://googlefonts.github.io/noto-emoji-animation/", license: "CC-BY-4.0", text: own("cc-by-4.0") }];
const app = [...packages("desktop"),
  { name: "libuiohook, Copyright (C) 2006-2023 Alexander Barker (inside uiohook-napi; source: https://github.com/kwhat/libuiohook)", license: "LGPL-3.0-or-later", text: `${own("lgpl-3.0")}\n\n${own("gpl-3.0")}` }];
const helper = [
  { name: "fyne.io/systray", license: "Apache-2.0", text: own("apache-2.0") },
  { name: "github.com/coder/websocket", license: "ISC", text: own("coder-websocket") },
  { name: "Go and golang.org/x/sys", license: "BSD-3-Clause", text: own("go") },
  { name: "github.com/godbus/dbus", license: "BSD-2-Clause", text: own("godbus") }];

// the same text once, under the names of everything that uses it
function write(file, intro, list) {
  const by = new Map();
  for (const p of list) { const t = by.get(p.text) ?? new Set(); t.add(`${p.name} (${p.license})`); by.set(p.text, t); }
  const line = "=".repeat(80);
  writeFileSync(file, `${intro}\n\n${[...by].map(([t, n]) => `${line}\n${[...n].sort().join("\n")}\n${line}\n\n${t}`).join("\n\n\n")}\n`);
  console.log(file, new Set(list.map((p) => p.name)).size, "parts");
}
write("public/licenses.txt", "BBASHI Chat is built with the work of many others. These are their licences: the site, the desktop apps and the push-to-talk helper.", [...site, ...app, ...helper]);
write("desktop/licenses.txt", "The BBASHI Chat app is built with the work of others. These are their licences.\nElectron's and Chromium's are in their own files beside this one, or at https://www.electronjs.org.", app);

const groups = JSON.parse(read("credits.json"));
writeFileSync("CREDITS.md", `# Credits

BBASHI Chat is built with the work of many others. Thank you.

The full licence texts are in [public/licenses.txt](public/licenses.txt). This page is made by \`npm run credits\` from \`credits.json\`.
${groups.map((g) => `\n## ${g.title}\n\n${g.items.map((i) => `- **[${i.name}](${i.url})** by ${i.by} (${i.license}): ${i.what}`).join("\n")}\n`).join("")}`);
