// The only things the website (and our picker) get from the app: window.bbashiDesktop, see app/ui/desktop.ts.
const { contextBridge, ipcRenderer } = require("electron");

// Only the chosen chat server and the app's own pages (picker, overlay) get it: not the sign-in pages of
// Discord, Google, Apple or Microsoft that pass through the same window.
const site = ipcRenderer.sendSync("origin");
if (location.origin === site || location.protocol === "file:") contextBridge.exposeInMainWorld("bbashiDesktop", {
  version: ipcRenderer.sendSync("version"),
  platform: ipcRenderer.sendSync("platform"),   // "win32" | "darwin"
  // macOS: push to talk needs the Accessibility permission ("needs-permission" until it's given)
  onPttStatus: (cb) => { const f = (_e, v) => cb(String(v)); ipcRenderer.on("ptt-status", f); ipcRenderer.invoke("ptt-status").then((v) => cb(String(v))); return () => ipcRenderer.removeListener("ptt-status", f); },
  openAccessibility: () => ipcRenderer.send("open-accessibility"),
  setHotkeys: (keys) => ipcRenderer.send("hotkeys", JSON.parse(JSON.stringify(keys ?? {}))),
  onHotkey: (cb) => { const f = (_e, w) => cb(w === "deaf" ? "deaf" : "mute"); ipcRenderer.on("hotkey", f); return () => ipcRenderer.removeListener("hotkey", f); },
  setPttKey: (key) => ipcRenderer.send("ptt-key", key ? JSON.parse(JSON.stringify(key)) : null),
  onPtt: (cb) => { const f = (_e, down) => cb(!!down); ipcRenderer.on("ptt", f); return () => ipcRenderer.removeListener("ptt", f); },
  overlay: (n) => ipcRenderer.send("overlay", JSON.parse(JSON.stringify(n))),
  setInCall: (v) => ipcRenderer.send("in-call", !!v),
  getSettings: () => ipcRenderer.invoke("get-settings"),
  setSetting: (k, v) => ipcRenderer.send("set-setting", String(k), !!v),
  // updates: the app downloaded a new version; restart into it when the person says so
  onUpdateReady: (cb) => { const f = (_e, v) => cb(String(v)); ipcRenderer.on("update-ready", f); ipcRenderer.invoke("update-ready").then((v) => v && cb(String(v))); return () => ipcRenderer.removeListener("update-ready", f); },
  restartToUpdate: () => ipcRenderer.send("restart-update"),
  checkUpdates: () => ipcRenderer.send("check-updates"),
  // the page's own share picker: the windows and screens to choose from, then which one (sharing starts right after)
  shareSources: () => ipcRenderer.invoke("share-sources"),
  shareChoose: (v) => ipcRenderer.send("share-choose", { id: String(v?.id ?? ""), sound: !!v?.sound }),
  // which chat server this app opens (server.html asks; the page's Settings and offline.html can open that)
  chooseServer: () => ipcRenderer.send("choose-server"),
  serverNow: () => ipcRenderer.invoke("server-now"),
  serverSet: (v) => ipcRenderer.invoke("server-set", String(v)),
  serverBack: () => ipcRenderer.send("server-back"),
  // for the screen picker (picker.html)
  onSources: (cb) => ipcRenderer.on("sources", (_e, data) => cb(data)),
  pick: (v) => ipcRenderer.send("picked", v),
  // for the overlay (overlay.html)
  onNote: (cb) => ipcRenderer.on("note", (_e, n) => cb(n)),
});
