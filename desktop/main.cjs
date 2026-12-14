// BBASHI Chat for Windows, Mac and Linux (Electron): a BBASHI Chat server (chosen at the first start, server.html)
// in its own window, plus what a browser
// can't do (see app/ui/desktop.ts for the page's side):
//   - push to talk that works inside games: uiohook hears the chosen key or mouse button everywhere
//   - a small overlay over games: "Bora joined voice" slides in at the top right, then out
//   - screen sharing with our own picker, with the computer's sound for windows too (Windows loopback)
//   - a tray icon (green dot in a call); closing the window keeps it running there, like Discord
//   - updates itself from the project's GitHub releases, else from chat.bbashi.com (signed by BBASHI GmbH)
const { app, BrowserWindow, Tray, Menu, ipcMain, session, shell, desktopCapturer, screen, nativeImage, systemPreferences, net, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { matches, keycodeOf } = require("./keys.cjs");

const MAC = process.platform === "darwin";
const HOME = "https://chat.bbashi.com";   // our own chat: apps from before the server could be chosen stay on it; updates come from here when GitHub doesn't answer
// Sign-in pages the window may open itself (everything else opens in the normal browser).
const SIGN_IN_HOSTS = ["discord.com", "accounts.google.com", "appleid.apple.com", "login.microsoftonline.com", "login.live.com", "account.live.com"];

/** Opens a link in the normal browser (or mail program). Only these kinds: others can start programs or reach other computers. */
function openOutside(url) {
  try { if (["https:", "http:", "mailto:"].includes(new URL(url).protocol)) void shell.openExternal(url); } catch {}
}

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.setAppUserModelId("com.bbashi.chat");

let win = null, tray = null, overlayWin = null, pickerWin = null, quitting = false, inCall = false;
const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
let settings = { overlay: true };
try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), "utf8")) }; } catch {}
// Which chat this app opens: settings.server, an https origin. None yet: the window asks (server.html).
/** What was typed ("chat.example.com", a pasted invite link) as { origin, path }, or null. http only for this computer. */
function parseServer(text) {
  let t = String(text ?? "").trim(); if (!t) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) t = "https://" + t;
  try {
    const u = new URL(t), here = ["localhost", "127.0.0.1"].includes(u.hostname);
    if (u.username || u.password || !(u.protocol === "https:" || (u.protocol === "http:" && here))) return null;
    if (!here && !u.hostname.includes(".")) return null;
    return { origin: u.origin, path: /^\/(join|c|g)\/[\w-]+$/.test(u.pathname) ? u.pathname + u.search : "/" };
  } catch { return null; }
}
if (!settings.server && settings.askedLogin) settings.server = HOME;   // used before this version
let ORIGIN = parseServer(process.env.BBASHI_URL || settings.server)?.origin ?? null;
const saveSettings = () => { try { fs.writeFileSync(settingsFile(), JSON.stringify(settings)); } catch {} };
const asset = (f) => path.join(__dirname, "build", f);

// ---------- the main window ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 500, backgroundColor: "#1d1e21", title: "BBASHI Chat",
    icon: asset("tray-idle.png"), autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false,
      },   // Chromium may slow its timers while hidden behind a game: voice, sound and push to talk (events) are not affected, and it saves CPU
  });
  // Sign-in providers (Google especially) refuse embedded browsers that say "Electron": look like Chrome.
  win.webContents.setUserAgent(win.webContents.getUserAgent().replace(/ (Electron|bbashi-chat|BBASHI Chat)\/\S+/g, ""));
  keepLoaded();
  openChat();
  win.once("ready-to-show", () => { if (!ORIGIN || !process.argv.includes("--hidden") && !app.getLoginItemSettings().wasOpenedAsHidden) win.show(); });
  win.on("close", (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });   // like Discord: keeps running by the clock

  // Links: our own pages and sign-in stay here; pop-out screen windows (about:blank, same site) open as windows;
  // anything else goes to the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "about:blank" || isOurs(url)) return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: asset("tray-idle.png") } };
    openOutside(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    const u = new URL(url);
    // "Continue with Discord/Google/…": in its own small window, so closing it cancels (the main window
    // has no back button), and it closes by itself once you're signed in
    if (u.origin === ORIGIN && u.pathname.startsWith("/api/account/oauth/")) { e.preventDefault(); signInWindow(url); return; }
    if (u.origin === ORIGIN || SIGN_IN_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith("." + h))) return;
    e.preventDefault(); openOutside(url);
  });
}

// The page didn't load (Windows starts the app before the Wi-Fi is up, the house or Cloudflare is down, the
// page crashed): say so in the window and keep trying, instead of an empty window until the app is quit.
const isOurs = (url) => { try { return !!ORIGIN && new URL(url).origin === ORIGIN; } catch { return false; } };
/** The chosen chat, or the question which one. */
function openChat(path = "/") {
  offline = false; clearTimeout(retryTimer);
  (ORIGIN ? win.loadURL(ORIGIN + path) : win.loadFile(path_("server.html"))).catch(() => {});   // keepLoaded() deals with it
}
const path_ = (f) => path.join(__dirname, f);
/** Our own page (server.html, offline.html) in the main window is asking, not a website. */
const fromOurPage = (e) => e.sender === win?.webContents && ["server.html", "offline.html"].some((f) => e.senderFrame?.url.split(/[?#]/)[0] === pathToFileURL(path_(f)).href);
function chooseServer() {
  offline = false; clearTimeout(retryTimer);
  win.loadFile(path_("server.html")).catch(() => {}); showWindow();
}
ipcMain.handle("server-now", (e) => (fromOurPage(e) ? ORIGIN : null));
ipcMain.on("server-back", (e) => { if (fromOurPage(e) && ORIGIN) openChat(); });
ipcMain.on("choose-server", (e) => { if (fromSite(e) || fromOurPage(e)) chooseServer(); });
/** Checks that there is a BBASHI Chat at the address, then opens it. Answers what's wrong, or "". */
ipcMain.handle("server-set", async (e, text) => {
  if (!fromOurPage(e)) return "";
  const s = parseServer(text);
  if (!s) return /^http:/i.test(String(text).trim()) ? "The address must start with https." : "That doesn't look like an address. It looks like chat.example.com.";
  let ok = false;
  try {
    const r = await net.fetch(s.origin + "/api/health", { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(10_000) });
    ok = (await r.json())?.app === true;
  } catch (err) { if (!(err instanceof SyntaxError)) return `Couldn't reach ${new URL(s.origin).host}. Check the address and your internet connection.`; }
  if (!ok) return `There's no BBASHI Chat at ${new URL(s.origin).host}.`;
  if (s.origin !== ORIGIN) {   // keys and the call belong to the page that set them
    pttKey = null; hotkeys = { mute: null, deaf: null }; held = false; inCall = false; tray?.setImage(trayIcon());
  }
  ORIGIN = s.origin; settings.server = ORIGIN; saveSettings(); buildTrayMenu(); openChat(s.path);
  return "";
});
let offline = false, retryTimer = null, trying = false;
function keepLoaded() {
  const wc = win.webContents;
  wc.on("did-fail-load", (_e, code, _d, _url, mainFrame) => { if (mainFrame && code !== -3) goOffline(); });   // -3: replaced by another page load
  wc.on("did-navigate", (_e, url, status) => { if (status >= 500 && isOurs(url)) goOffline(); });
  wc.on("render-process-gone", (_e, d) => { if (d.reason !== "clean-exit" && !quitting) goOffline(); });
}
function goOffline() {
  if (!win || win.isDestroyed()) return;
  offline = true;
  setImmediate(() => { if (offline) win.loadFile(path.join(__dirname, "offline.html")).catch(() => {}); });
  clearTimeout(retryTimer); retryTimer = setTimeout(retry, 3000);
}
async function retry() {
  clearTimeout(retryTimer);
  if (!offline || trying) return;
  trying = true;
  let up = false;
  try { up = (await net.fetch(ORIGIN, { cache: "no-store", signal: AbortSignal.timeout(10_000) })).status < 500; } catch {}
  trying = false;
  if (!offline || !win || win.isDestroyed()) return;
  if (up) openChat(); else retryTimer = setTimeout(retry, 5000);
}
function reloadChat() { showWindow(); if (offline) void retry(); else if (win) openChat(); }

let authWin = null;
function signInWindow(url) {
  if (authWin && !authWin.isDestroyed()) { authWin.focus(); return; }
  authWin = new BrowserWindow({ parent: win, modal: false, width: 520, height: 720, title: "Sign in", autoHideMenuBar: true, backgroundColor: "#1d1e21",
    webPreferences: { contextIsolation: true, sandbox: true } });   // no bridge here: it's someone else's page
  authWin.webContents.setUserAgent(win.webContents.getUserAgent());
  const done = (to) => { const w = authWin; authWin = null; if (w && !w.isDestroyed()) w.close(); win?.loadURL(to); win?.show(); };
  // back on our site (signed in, or a sign-in message): hand that page to the main window
  const back = (_e, to) => { try { const u = new URL(to); if (u.origin === ORIGIN && !u.pathname.startsWith("/api/account/oauth/")) done(to); } catch {} };
  authWin.webContents.on("did-navigate", back);
  authWin.webContents.on("did-redirect-navigation", back);
  authWin.webContents.setWindowOpenHandler(({ url: u }) => { openOutside(u); return { action: "deny" }; });
  authWin.on("closed", () => { authWin = null; });
  authWin.loadURL(url);
}

function showWindow() { if (!win) return; if (offline) void retry(); if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
app.on("second-instance", showWindow);
app.on("activate", showWindow);   // macOS: a click on the Dock icon

// ---------- tray ----------
function trayIcon() {
  if (MAC) { const i = nativeImage.createFromPath(asset("trayTemplate.png")); i.setTemplateImage(true); return i; }   // macOS colours it for the menu bar
  return nativeImage.createFromPath(asset(inCall ? "tray-on.png" : "tray-idle.png"));
}
function buildTrayMenu() {
  tray?.setContextMenu(Menu.buildFromTemplate([
    { label: "Open BBASHI Chat", click: showWindow },
    { label: "Reload", click: reloadChat },
    { label: "Change server…", click: chooseServer },
    { type: "separator" },
    { label: `Version ${app.getVersion()}`, enabled: false },
    ...(readyVersion ? [{ label: `Restart to update (${readyVersion})`, click: restartToUpdate }] : []),
    { label: "Quit BBASHI Chat", click: () => { quitting = true; app.quit(); } },
  ]));
}
function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip("BBASHI Chat");
  buildTrayMenu();
  tray.on("click", showWindow);
}

// ---------- push to talk in games (uiohook: every key and mouse button, wherever focus is) ----------
let pttKey = null, held = false, hook = null, hotkeys = { mute: null, deaf: null };
const down = new Set();   // mute/deafen keys currently held (so holding one doesn't toggle again and again)
// macOS only lets an app hear keys in other apps once it's allowed under Privacy & Security → Accessibility.
let pttStatus = "ok", permTimer = null;
function setPttStatus(v) { pttStatus = v; win?.webContents.send("ptt-status", v); }
function startHook() {
  if (hook) return;
  if (MAC && !systemPreferences.isTrustedAccessibilityClient(false)) {
    if (pttStatus !== "needs-permission") { systemPreferences.isTrustedAccessibilityClient(true); setPttStatus("needs-permission"); }   // macOS shows its own prompt once
    clearInterval(permTimer);
    permTimer = setInterval(() => { if (systemPreferences.isTrustedAccessibilityClient(false)) { clearInterval(permTimer); setPttStatus("ok"); startHook(); } }, 2000);
    return;
  }
  try { hook = require("uiohook-napi").uIOhook; } catch (e) { console.error("no input hook:", e); return; }
  const send = (down) => { if (held === down) return; held = down; win?.webContents.send("ptt", down); };
  hook.on("keydown", (e) => {
    if (matches(pttKey, e, false)) send(true);
    // mute / deafen keys: key + exactly the modifiers chosen; once per press (not while held)
    for (const w of ["mute", "deaf"]) {
      const c = hotkeys[w];
      if (!c || down.has(w) || keycodeOf(c.code) !== e.keycode) continue;
      if (!!c.ctrl !== !!e.ctrlKey || !!c.alt !== !!e.altKey || !!c.shift !== !!e.shiftKey || !!c.meta !== !!e.metaKey) continue;
      down.add(w); win?.webContents.send("hotkey", w);
    }
  });
  hook.on("keyup", (e) => {
    if (matches(pttKey, e, false)) send(false);
    for (const w of ["mute", "deaf"]) if (hotkeys[w] && keycodeOf(hotkeys[w].code) === e.keycode) down.delete(w);
  });
  hook.on("mousedown", (e) => { if (matches(pttKey, e, true)) send(true); });
  hook.on("mouseup", (e) => { if (matches(pttKey, e, true)) send(false); });
  hook.start();
}
ipcMain.on("hotkeys", (e, k) => {
  if (!fromSite(e)) return;
  const ok = (c) => (c && typeof c.code === "string" ? { code: c.code, ctrl: !!c.ctrl, alt: !!c.alt, shift: !!c.shift, meta: !!c.meta } : null);
  hotkeys = { mute: ok(k?.mute), deaf: ok(k?.deaf) };
  if (hotkeys.mute || hotkeys.deaf) startHook();
});
ipcMain.on("ptt-key", (e, key) => {
  if (!fromSite(e)) return;
  pttKey = key && (key.kind === "key" || key.kind === "mouse") ? key : null;
  if (pttKey) startHook();
  if (!pttKey && held) { held = false; win?.webContents.send("ptt", false); }
});

// ---------- the overlay over games ----------
function overlay() {
  if (overlayWin && !overlayWin.isDestroyed()) return overlayWin;
  const { workArea } = screen.getPrimaryDisplay();
  overlayWin = new BrowserWindow({
    width: 340, height: 260, x: workArea.x + workArea.width - 356, y: workArea.y + 16,
    transparent: true, frame: false, resizable: false, movable: false, focusable: false, skipTaskbar: true, hasShadow: false,
    alwaysOnTop: true, show: false, ...(MAC ? { type: "panel" } : {}),   // macOS: a panel can float over full-screen games
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true },
  });
  overlayWin.setAlwaysOnTop(true, "screen-saver");
  overlayWin.setIgnoreMouseEvents(true);   // clicks go through to the game
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.loadFile(path.join(__dirname, "overlay.html"));
  return overlayWin;
}
let overlayTimer = null;
ipcMain.on("overlay", (e, note) => {
  if (!fromSite(e) || !settings.overlay || !note || typeof note.text !== "string") return;
  if (win?.isFocused()) return;   // BBASHI Chat is in front: you can see it there
  const o = overlay();
  const show = () => { o.webContents.send("note", { text: String(note.text).slice(0, 140), name: String(note.name ?? "").slice(0, 32),
    avatar: typeof note.avatar === "string" && note.avatar.startsWith("data:image/") ? note.avatar : null, kind: note.kind }); o.showInactive(); };
  if (o.webContents.isLoading()) o.webContents.once("did-finish-load", show); else show();
  clearTimeout(overlayTimer);
  overlayTimer = setTimeout(() => { if (!o.isDestroyed()) o.hide(); }, 6000);
});

ipcMain.on("version", (e) => { e.returnValue = app.getVersion(); });
ipcMain.on("platform", (e) => { e.returnValue = process.platform; });
ipcMain.handle("ptt-status", () => pttStatus);
ipcMain.on("open-accessibility", (e) => { if (fromSite(e) && MAC) void shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"); });
ipcMain.on("origin", (e) => { e.returnValue = ORIGIN; });
/** Messages about keys and the overlay only count from our own site in the main window. */
const fromSite = (e) => e.sender === win?.webContents && (() => { try { return !!ORIGIN && new URL(e.senderFrame.url).origin === ORIGIN; } catch { return false; } })();
ipcMain.on("in-call", (_e, v) => { inCall = !!v; tray?.setImage(trayIcon()); if (MAC) tray?.setTitle(inCall ? "●" : ""); });
ipcMain.handle("get-settings", () => ({ overlay: settings.overlay, openAtLogin: app.getLoginItemSettings().openAtLogin }));
ipcMain.on("set-setting", (e, key, value) => {
  if (!fromSite(e)) return;
  if (key === "overlay") { settings.overlay = !!value; saveSettings(); }
  if (key === "openAtLogin") app.setLoginItemSettings(MAC ? { openAtLogin: !!value, openAsHidden: true } : { openAtLogin: !!value, args: ["--hidden"] });
});

// ---------- screen sharing: our own picker (browsers show theirs; Electron leaves it to the app) ----------
function pickSource(sources) {
  return new Promise((resolve) => {
    pickerWin = new BrowserWindow({
      parent: win, modal: true, width: 760, height: 560, resizable: true, title: "Share your screen", autoHideMenuBar: true,
      backgroundColor: "#1d1e21", webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true },
    });
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); if (pickerWin && !pickerWin.isDestroyed()) pickerWin.close(); pickerWin = null; };
    const picked = (e, v) => { if (pickerWin && e.sender === pickerWin.webContents) finish(v); };   // only this window decides, never the page
    ipcMain.on("picked", picked);
    pickerWin.on("closed", () => { ipcMain.removeListener("picked", picked); finish(null); });
    pickerWin.loadFile(path.join(__dirname, "picker.html"));
    pickerWin.webContents.once("did-finish-load", () => pickerWin.webContents.send("sources", { canSound: process.platform === "win32", list: srcList(sources) }));
  });
}

// The page's own picker (a panel by the share button, newer apps): it asks for the windows, the person picks,
// the page says which one and then starts sharing; the request below takes that pick instead of opening picker.html.
const srcList = (sources) => sources.map((s) => ({ id: s.id, name: s.name, screen: s.id.startsWith("screen:"), thumb: s.thumbnail.toDataURL(), icon: s.appIcon?.toDataURL() ?? null }));
let pagePick = null;   // { id, sound, at }
ipcMain.handle("share-sources", async (e) => {
  if (!fromSite(e) || !(await allowed())) return null;
  const sources = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true });
  return { canSound: process.platform === "win32", list: srcList(sources) };
});
ipcMain.on("share-choose", (e, v) => { if (fromSite(e) && v && typeof v.id === "string") pagePick = { id: v.id, sound: !!v.sound, at: Date.now() }; });

// The chat's page can ask for the microphone, camera and screen. Our own chat may; any other server only after the person
// said so here, in the app (asked once per server): a page could otherwise look at the screen without anyone noticing.
let asking = null, saidNo = { origin: null, at: 0 };
function allowed(origin = ORIGIN) {
  if (!origin || origin !== ORIGIN) return Promise.resolve(false);
  if (origin === HOME || settings.trusted?.includes(origin)) return Promise.resolve(true);
  if (saidNo.origin === origin && Date.now() - saidNo.at < 30_000) return Promise.resolve(false);   // don't ask again right away
  return (asking ??= dialog.showMessageBox(win, {
    type: "question", buttons: ["Allow", "Don't allow"], defaultId: 1, cancelId: 1, noLink: true, title: "BBASHI Chat",
    message: `Allow ${new URL(origin).host} to use your microphone, camera and screen?`,
    detail: "It needs them for calls. Only allow a chat run by someone you trust: after this, it can use them without asking again.",
  }).then(({ response }) => {
    if (response === 0) { settings.trusted = [...new Set([...(settings.trusted ?? []), origin])]; saveSettings(); return true; }
    saidNo = { origin, at: Date.now() }; return false;
  }).catch(() => false).finally(() => { asking = null; }));
}

let updaterWired = false, readyVersion = null;
function restartToUpdate() {
  quitting = true;
  try { hook?.stop(); } catch {}
  require("electron-updater").autoUpdater.quitAndInstall(true, true);   // quietly, then start again
}
ipcMain.on("restart-update", (e) => { if (fromSite(e) && readyVersion) restartToUpdate(); });
ipcMain.handle("update-ready", () => readyVersion);   // a page loaded after the download asks
// the page asks when it (re)loads, e.g. after a website update: app releases go out with those, so look now (at most every 10 minutes)
let lastAsk = 0;
ipcMain.on("check-updates", (e) => { if (!fromSite(e) || readyVersion || Date.now() - lastAsk < 600_000) return; void checkUpdates(); });

// ---------- updates ----------
// From the project's GitHub releases, the same for every server's people. If GitHub doesn't answer: from our own chat, which only
// lets in people past its password (so its cookies go along, to that address alone).
// Started from the source, nothing is looked for, unless BBASHI_UPDATES names the two addresses (for tests: it looks, never downloads).
const test = !app.isPackaged && process.env.BBASHI_UPDATES ? process.env.BBASHI_UPDATES.split(" ") : null;
const FEEDS = test ?? ["https://github.com/BBASHI-Labs/bbashi-chat/releases/latest/download", HOME + "/downloads/desktop"];
async function checkUpdates() {
  if (!app.isPackaged && !test) return;
  lastAsk = Date.now();
  try {
    const { autoUpdater } = require("electron-updater");
    autoUpdater.autoDownload = !test; autoUpdater.autoInstallOnAppQuit = !test;
    if (test) autoUpdater.forceDevUpdateConfig = true;
    if (!updaterWired) {
      updaterWired = true;
      // downloaded: tell the page (it shows "BBASHI Chat x is ready: Restart now") and offer it in the tray menu
      autoUpdater.on("update-downloaded", (info) => {
        readyVersion = info?.version ?? "a new version";
        win?.webContents.send("update-ready", readyVersion);
        buildTrayMenu();
      });
    }
    for (const url of FEEDS) {
      const ours = url !== FEEDS[0] && (await session.defaultSession.cookies.get({ url: test ? url : HOME })).map((c) => `${c.name}=${c.value}`).join("; ");
      if (url !== FEEDS[0] && !ours) continue;   // never signed in there: it would only say no
      autoUpdater.requestHeaders = ours ? { Cookie: ours } : null;
      autoUpdater.setFeedURL({ provider: "generic", url });
      try { await autoUpdater.checkForUpdates(); return; } catch (e) { console.error("update check:", new URL(url).host, String(e?.message ?? e).split("\n")[0]); }
    }
  } catch (e) { console.error("update check:", e?.message ?? e); }
}

app.whenReady().then(() => {
  // camera, mic, screens and notifications for our site; nothing for anyone else
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => {
    const origin = new URL(details.requestingUrl || wc.getURL()).origin;
    if (origin !== ORIGIN) return cb(false);
    if (perm === "media") return void allowed(origin).then(cb);
    cb(["display-capture", "notifications", "clipboard-sanitized-write", "fullscreen"].includes(perm));
  });
  session.defaultSession.setDisplayMediaRequestHandler(async (req, cb) => {
    try {
      if (!isOurs(req.securityOrigin) || !(await allowed())) return cb({});
      const sources = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true });
      // picked in the page a moment ago (and still there): use it; otherwise our picker window
      const early = pagePick && Date.now() - pagePick.at < 20_000 && sources.some((s) => s.id === pagePick.id) ? pagePick : null;
      pagePick = null;
      const pick = early ?? await pickSource(sources);
      const src = pick && sources.find((s) => s.id === pick.id);
      if (!src) return cb({});
      // Windows: the computer's sound comes along (also for a single window: browsers can't do that part)
      cb(pick.sound && process.platform === "win32" ? { video: src, audio: "loopback" } : { video: src });
    } catch { cb({}); }
  });
  createWindow();
  createTray();
  if (!settings.askedLogin) {   // first start: start with Windows, like Discord (switch off in Settings)
    app.setLoginItemSettings(MAC ? { openAtLogin: true, openAsHidden: true } : { openAtLogin: true, args: ["--hidden"] });
    settings.askedLogin = true; saveSettings();
  }
  setTimeout(checkUpdates, 10_000);
  setInterval(checkUpdates, 3600_000);   // hourly; the page also asks after each website update (below)
});

app.on("before-quit", () => { quitting = true; try { hook?.stop(); } catch {} });
app.on("window-all-closed", () => {});   // stays in the tray
