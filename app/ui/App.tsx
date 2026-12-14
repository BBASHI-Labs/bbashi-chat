"use client";
// The whole app on one screen: channels on the left (with who is in voice), the open channel on
// the right (the call on top when you're in it, the chat below). On a phone the channels slide in.
import { errText } from "./errText";
import { loadAutoJoin } from "./autoJoin";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Channel, Message } from "@/lib/db";
import type { Presence } from "@/lib/livekit";
import type { LiveEvent, Viewers } from "@/lib/events";
type Recs = Extract<LiveEvent, { type: "recording" }>["recording"];
import { loadShareQuality, saveShareQuality, useVoice, warmVoice, type ShareQuality } from "./voice";
import { Stage } from "./Stage";
import { Chat, mentionsMe } from "./Chat";
import { notifyAbout } from "./notify";
import { Level, Profile, Settings, tidyDevice } from "./Settings";
import { Avatar, Icon } from "./icons";
import { loadAvatars } from "./avatars";
import { loadNoto, loadOwnEmoji, setStillEmoji } from "./emoji";
import { keyLabel } from "./ptt";
import { PersonMenu } from "./PersonMenu";
import { WhatsNew } from "./WhatsNew";
import { applySite } from "./SiteLook";
import { SharePicker, canPickInPage } from "./SharePicker";
import { Badge } from "./rank";
import { startSync } from "./sync";
import { appDownload, desktop, loadMuteKeys } from "./desktop";
import { ChannelDialog, ChannelIcon } from "./ChannelDialog";
import { Members } from "./Members";
import { OwnerPage } from "./OwnerPage";
import { keptChannel, reloadHere } from "./reload";
import { TERMS_VERSION } from "@/lib/terms";
import { PROJECT, site } from "@/lib/site";

async function api<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(await errText(r));
  return r.status === 204 ? (undefined as T) : r.json();
}

export function App({ me, account, initialChannels, version, siteOwner = false, termsOk = null, guest = null }: { me: string; account: { id: number; name: string } | null; initialChannels: Channel[]; version: string; siteOwner?: boolean;
  /** in on a guest pass: the one room they may use (no other rooms, no account, no app download) */ guest?: number | null;
  /** has this account agreed to the current terms of use (null: a guest, kept on the device) */ termsOk?: boolean | null }) {
  const [channels, setChannels] = useState(initialChannels);
  const [openId, setOpenIdNow] = useState(guest ?? 0);   // no channel until you pick one
  // Picking or leaving a channel is remembered on this device (0 = none open).
  const setOpenId = useCallback((id: number) => { setOpenIdNow(id); try { localStorage.setItem("lvc:channel", String(id)); } catch {} }, []);
  const [msgs, setMsgs] = useState<Record<number, Message[]>>({});
  const [older, setOlder] = useState<Record<number, boolean>>({});
  const [unread, setUnread] = useState<Record<number, number>>({});
  const [mentioned, setMentioned] = useState<Record<number, boolean>>({});   // someone @'d you there (gold @ badge)
  const meRef = useRef(me); meRef.current = me;
  const channelsRef = useRef(channels); channelsRef.current = channels;
  const [presence, setPresence] = useState<Presence>({});
  const [viewers, setViewers] = useState<Viewers>({});
  const [recs, setRecs] = useState<Recs>({});   // calls being recorded, per channel
  const [recConfirm, setRecConfirm] = useState(false);
  const clientId = useRef("");
  const [drawer, setDrawer] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [dialog, setDialog] = useState<"new" | "new-private" | "edit" | null>(null);   // the channel dialog
  const [members, setMembers] = useState(false);       // a private channel's people panel
  const [ownerPage, setOwnerPage] = useState(false);   // the site owner's page
  const [reportsTick, setReportsTick] = useState(0);   // bumped when something is reported (site owner)
  const [openReports, setOpenReports] = useState(0);
  const [joinNote, setJoinNote] = useState("");        // a private channel's invite link, waiting for an account
  const [online, setOnline] = useState(true);
  const [settings, setSettings] = useState(false);
  // The terms bar: shown once to everyone who hasn't agreed to the current terms (accounts on the server, guests per device).
  const [termsBar, setTermsBar] = useState(false);
  const [topPick, setTopPick] = useState<HTMLElement | null>(null);   // the app's share picker, opened from the channel's top bar
  useEffect(() => {
    if (termsOk !== null) { setTermsBar(!termsOk); return; }
    try { setTermsBar(Number(localStorage.getItem("lvc:termsV")) < TERMS_VERSION); } catch {}
  }, [termsOk]);
  const agree = () => {
    setTermsBar(false);
    try { localStorage.setItem("lvc:termsV", String(TERMS_VERSION)); } catch {}
    void fetch("/api/terms", { method: "POST" }).catch(() => {});
  };
  // Wide window (a computer): the call sits in a column on the right of the chat instead of above it.
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(min-width: 1000px)");
    const f = () => setWide(mq.matches);
    f(); mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  const [profile, setProfile] = useState(false);   // your profile panel (a click on your picture)
  // back from a "forgot password" link: open your profile on "pick a new password"
  useEffect(() => { if (new URLSearchParams(location.search).get("reset")) { setProfile(true); history.replaceState(null, "", "/"); } }, []);
  useEffect(() => { if (new URLSearchParams(location.search).get("blocked")) { history.replaceState(null, "", "/"); setTimeout(() => setToast("That account was blocked by the site owner."), 300); } }, []);
  const [toast, setToast] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");   // invite link to copy by hand (no clipboard access)
  const [copied, setCopied] = useState(false);   // the invite button says "Copied" for a moment
  const [streamKey, setStreamKey] = useState(0);   // bumped to reconnect the live stream (after unlocking)
  const voice = useVoice();
  const [getApp, setGetApp] = useState<{ label: string; href: string; soon?: boolean } | null>(null);   // the app for this computer (none in the app, on phones)
  const [gotApp, setGotApp] = useState(true);   // clicked the Windows app download on this device? (hides its NEW tag)
  const [update, setUpdate] = useState("");
  // A new version went live (the server said so on reconnecting): reload, but never in the middle of a call.
  const [newVersion, setNewVersion] = useState(false);
  const versionRef = useRef(version); versionRef.current = version;
  useEffect(() => { if (newVersion && voice.channelId === null) reloadHere(); }, [newVersion, voice.channelId]);   // Windows app: a downloaded update's version, waiting for a restart
  useEffect(() => desktop()?.onUpdateReady?.(setUpdate), []);
  useEffect(() => { desktop()?.checkUpdates?.(); }, []);   // the page loads fresh after each website update: the app looks too
  useEffect(() => {
    const a = appDownload();   // shown once its file is really there (the Mac one comes from a separate release)
    // the Mac one comes from a separate release: until its file is there, Macs see "coming soon"
    if (a) void fetch(a.href, { method: "HEAD" }).then((r) => { if (r.ok) setGetApp(a); else if (a.label === "Mac app") setGetApp({ ...a, soon: true }); }).catch(() => {});
    try { setGotApp(localStorage.getItem("lvc:gotApp") === "1"); } catch { setGotApp(false); } }, []);
  const [ranks, setRanks] = useState<Record<string, number>>({});   // by name: accounts' ranks (guests have none)
  const loadRanks = useCallback(() => { fetch("/api/ranks").then((r) => (r.ok ? r.json() : {})).then(setRanks).catch(() => {}); }, []);
  // Desktop app: global mute / deafen keys (Settings) -> toggle, also while a game is in front
  const voiceRef = useRef(voice); voiceRef.current = voice;
  useEffect(() => {
    const d = desktop();
    if (!d?.onHotkey) return;
    d.setHotkeys?.(loadMuteKeys());
    return d.onHotkey((w) => { const v = voiceRef.current; if (v.channelId === null) return; void (w === "mute" ? v.toggleMute() : v.toggleDeafen()); });
  }, []);
  const accountId = account?.id;
  useEffect(() => (accountId ? startSync() : undefined), [accountId]);
  const openRef = useRef(openId);
  openRef.current = openId;

  const open = channels.find((c) => c.id === openId);   // openId 0: no channel open
  const inCallHere = voice.channelId === open?.id;
  const callChannel = channels.find((c) => c.id === voice.channelId);
  // From a device bubble: Settings, on its Voice or Video page.
  const openSettingsAt = (tab: "voice" | "video") => { try { localStorage.setItem("lvc:setTab", tab); } catch {} setSettings(true); };
  // Recording (private channels only): start asks first; stop is one click, only for whoever started it (it stops by itself when they leave).
  const recNow = voice.channelId !== null ? recs[voice.channelId] ?? null : null;
  // Stopping saves it: say so, so nobody fears it is lost.
  const setRecording = (channel: number, on: boolean) =>
    void api(`/api/channels/${channel}/record`, "POST", { on })
      .then(() => { if (!on) say(site().scribe ? "Saving the recording: it's in the chat now, the transcript follows." : "Saving the recording: it's in the chat in a moment."); })
      .catch((e) => say((e as Error).message));
  // Opening a room from the list: with "Join the call when I open a room" on (Settings > Voice), into its call too,
  // unless you're already in a call (never pulled out of one) or the room has no voice.
  const openRoom = (c: Channel) => {
    setOpenId(c.id); setDrawer(false);
    if (loadAutoJoin() && voice.channelId === null && voice.state !== "connecting" && c.access && c.allow.voice && !c.watching) void voice.join(c.id);
  };
  const recCtl = !guest && callChannel?.kind === "private" && !callChannel.watching && voice.state === "connected"
    ? { on: !!recNow, by: recNow && recNow.by !== me ? recNow.by : null,
        toggle: () => (recNow ? (recNow.by === me ? setRecording(callChannel.id, false) : say(`Only ${recNow.by} can stop the recording. It stops and saves by itself when they leave the call.`)) : setRecConfirm(true)) } : undefined;

  // Start with no channel open (you pick one). A link (?c=) opens its channel; the app's own reloads reopen yours.
  useEffect(() => {
    const fromLink = Number(new URLSearchParams(location.search).get("c"));
    if (fromLink && initialChannels.some((c) => c.id === fromLink)) {
      setOpenId(fromLink);
      history.replaceState(null, "", "/");
      return;
    }
    const kept = keptChannel();
    if (kept && initialChannels.some((c) => c.id === kept)) setOpenIdNow(kept);
  }, [initialChannels, setOpenId]);

  const here = useCallback(async (channel: number) => {
    if (!clientId.current) return;
    await fetch("/api/here", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client: clientId.current, channel }) }).catch(() => {});
  }, []);
  useEffect(() => { void here(openId); }, [openId, here]);
  // Emoji move unless Data saver is on or the system asks for less motion
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)"), f = () => setStillEmoji(voice.dataSaver || mq.matches);
    f(); mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [voice.dataSaver]);
  // Check in every 25 s (pages that stop checking in are dropped), and say where we are.
  useEffect(() => {
    const t = setInterval(() => {
      if (!clientId.current) return;
      void fetch("/api/here", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client: clientId.current, channel: openRef.current, alive: true }) }).catch(() => {});
    }, 25_000);
    return () => clearInterval(t);
  }, []);
  // Closing or reloading the page: say so right away (else you'd show in two places until the old stream times out).
  useEffect(() => {
    const bye = () => { if (clientId.current) navigator.sendBeacon("/api/here", new Blob([JSON.stringify({ client: clientId.current, gone: true })], { type: "application/json" })); };
    addEventListener("pagehide", bye);
    return () => removeEventListener("pagehide", bye);
  }, []);

  // The channel list. Only the newest request's answer counts, so an older one finishing late
  // (sent before a new channel's maker key arrived) can't overwrite a newer one.
  const chSeq = useRef(0);
  const loadChannels = useCallback(async () => {
    const n = ++chSeq.current;
    try { const list = await api<Channel[]>("/api/channels"); if (n === chSeq.current) setChannels(list); } catch {}
  }, []);

  const loadMessages = useCallback(async (id: number) => {
    const m = await api<Message[]>(`/api/channels/${id}/messages`);
    setMsgs((x) => ({ ...x, [id]: m }));
    setOlder((x) => ({ ...x, [id]: m.length >= 60 }));
  }, []);

  useEffect(() => {
    if (!open?.access) return;
    setUnread((u) => ({ ...u, [open.id]: 0 }));
    setMentioned((x) => ({ ...x, [open.id]: false }));
    void loadMessages(open.id);
  }, [open?.id, open?.access, loadMessages]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadOlder = useCallback(async () => {
    const id = openRef.current, first = msgs[id]?.[0];
    if (!first) return;
    const m = await api<Message[]>(`/api/channels/${id}/messages?before=${first.id}`);
    setOlder((x) => ({ ...x, [id]: m.length >= 60 }));
    setMsgs((x) => ({ ...x, [id]: [...m, ...(x[id] ?? [])] }));
  }, [msgs]);

  // Live updates. EventSource reconnects by itself; on reconnect, catch up on the open channel.
  useEffect(() => {
    clientId.current ||= Math.random().toString(36).slice(2, 12);
    const es = new EventSource(`/api/events?client=${clientId.current}&channel=${openRef.current}`);
    let wasDown = false;
    es.onopen = () => {
      setOnline(true);
      void here(openRef.current);
      void loadAvatars(); void loadOwnEmoji(); loadNoto();
      loadRanks();
      if (wasDown) { void loadMessages(openRef.current); void loadChannels(); }
      wasDown = false;
    };
    let retry: ReturnType<typeof setTimeout> | undefined;
    es.onerror = () => {
      wasDown = true; setOnline(false);
      // EventSource gives up for good when the server refuses (e.g. 401 after the site password changed):
      // if we're no longer let in, reload to the password page; otherwise open a fresh stream shortly.
      if (es.readyState === EventSource.CLOSED && !retry) retry = setTimeout(async () => {
        const r = await fetch("/api/channels").catch(() => null);
        if (r?.status === 401) reloadHere(); else setStreamKey((k) => k + 1);
      }, 2000);
    };
    es.onmessage = (ev) => {
      const e = JSON.parse(ev.data) as LiveEvent;
      if (e.type === "presence") setPresence(e.presence);
      else if (e.type === "viewers") setViewers(e.viewers);
      else if (e.type === "recording") setRecs(e.recording);
      else if (e.type === "channels") void loadChannels();
      else if (e.type === "guest-out") { void voice.leave(); location.reload(); }   // their pass ended, or the owner blocked them: the page says so
      else if (e.type === "avatars") void loadAvatars();
      else if (e.type === "emoji") void loadOwnEmoji();
      else if (e.type === "site") { applySite(e.site); setSiteAt((n) => n + 1); }   // the owner changed the name, logo or colour
      else if (e.type === "reports") setReportsTick((t) => t + 1);
      else if (e.type === "ranks") loadRanks();
      else if (e.type === "hello" && e.version !== versionRef.current && versionRef.current !== "dev") setNewVersion(true);
      else if (e.type === "nudge") { if (e.channelId !== openRef.current) setUnread((u) => ({ ...u, [e.channelId]: (u[e.channelId] ?? 0) + 1 })); }
      else if (e.type === "message") {
        const m = e.message;
        setMsgs((x) => x[m.channelId] && !x[m.channelId].some((y) => y.id === m.id) ? { ...x, [m.channelId]: [...x[m.channelId], m] } : x);
        const away = m.channelId !== openRef.current || document.hidden || !document.hasFocus();
        if (m.channelId !== openRef.current) setUnread((u) => ({ ...u, [m.channelId]: (u[m.channelId] ?? 0) + 1 }));
        const forMe = mentionsMe(m, meRef.current);
        if (forMe && m.channelId !== openRef.current) setMentioned((x) => ({ ...x, [m.channelId]: true }));
        if (away && m.author !== meRef.current) notifyAbout(m, forMe, channelsRef.current.find((c) => c.id === m.channelId)?.name ?? "", (id) => { setOpenId(id); setDrawer(false); });
      }
      else if (e.type === "message-update") {
        const m = e.message;
        setMsgs((x) => x[m.channelId] ? { ...x, [m.channelId]: x[m.channelId].map((y) => (y.id === m.id ? m : y)) } : x);
      }
    };
    return () => { es.close(); clearTimeout(retry); };
  }, [loadMessages, loadChannels, here, streamKey, loadRanks]);

  // If the open channel was deleted, close it.
  // A channel just made or joined: opened as soon as it's in the list (the live "channels" reload can race the reply).
  const [toOpen, setToOpen] = useState(0);
  useEffect(() => { if (toOpen && channels.some((c) => c.id === toOpen)) { setOpenId(toOpen); setToOpen(0); setDrawer(false); } }, [channels, toOpen, setOpenId]);
  useEffect(() => { if (openId && !toOpen && !channels.some((c) => c.id === openId)) setOpenId(0); }, [channels, openId, setOpenId, toOpen]);

  // Leave the open channel: close it (and hang up if you're in voice there).
  const leaveChannel = () => {
    if (inCallHere) void voice.leave();
    setOpenId(0);
  };
  useEffect(() => {
    if (voice.channelId && channels.length && !channels.some((c) => c.id === voice.channelId)) void voice.leave();
  }, [channels, voice]);

  const [siteAt, setSiteAt] = useState(0);   // redraws everything that shows the site's name
  const say = useCallback((t: string) => { setToast(t); setTimeout(() => setToast((x) => (x === t ? "" : x)), 2500); }, []);
  const reloadChannels = useCallback(async () => {
    await loadChannels();
    setStreamKey((k) => k + 1);   // the live stream picks up the new channel key
  }, [loadChannels]);

  // Copy (or, on a phone, share) an invite link: to the open channel, or to the app.
  const invite = async () => {
    try {
      const { path } = await api<{ path: string }>(`/api/invite${open ? `?channel=${open.id}` : ""}`);
      const url = location.origin + path;
      const text = open ? `Join me in #${open.name} on ${site().name}` : `Join me on ${site().name}`;
      if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: site().name, text, url }).catch(() => {}); return; }
      try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
      catch { setInviteUrl(url); }   // no clipboard here: show the link to copy by hand
    } catch (e) { say((e as Error).message); }
  };

  // Unread count in the tab title.
  useEffect(() => {
    const n = Object.values(unread).reduce((a, b) => a + b, 0);
    document.title = n ? `(${n}) ${site().name}` : site().name;
  }, [unread, siteAt]);

  // The channel dialog saved. (For a new channel, the live update may arrive first, without "mine": the reply wins.)
  const saved = async (c: Channel) => {
    const isNew = dialog !== "edit";
    setDialog(null);
    if (!isNew) setChannels((x) => x.map((y) => (y.id === c.id ? c : y)));
    if (isNew) setToOpen(c.id); else say("Saved");
    await reloadChannels();
  };
  // Making a channel needs an account: guests are shown how to get one.
  const newChannel = (kind: "new" | "new-private") => {
    if (!account) { say("Making your own channels needs an account: sign in or join first."); setProfile(true); return; }
    setDialog(kind);
  };
  // A private channel's invite link (/c/<token> left it in a cookie): join once signed in, then open it.
  useEffect(() => {
    const token = document.cookie.match(/(?:^|; )lvc_join=([\w-]+)/)?.[1];
    if (!token) return;
    void (async () => {
      const r = await fetch("/api/channels/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
      const j = r.ok ? await r.json() : null;
      if (j?.needAccount) { setJoinNote(j.name); return; }   // keep the cookie: after signing in this runs again
      document.cookie = "lvc_join=; max-age=0; path=/";
      if (!j) { say(await errText(r)); return; }
      setToOpen(j.id); await reloadChannels(); say(`You're in #${j.name}`);
    })();
  }, [account]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Site owner: how many reports are waiting.
  useEffect(() => {
    if (!siteOwner) return;
    void fetch("/api/admin").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setOpenReports(d.reports.filter((x: { done: number | null }) => !x.done).length); }).catch(() => {});
  }, [siteOwner, reportsTick]);
  // Added to a private channel: the card's "Open" (marks it seen) or "Leave it".
  const seenInvite = (c: Channel, leave = false) => {
    void api(`/api/channels/${c.id}/people`, "POST", leave ? { leave: true } : { seen: true }).then(() => loadChannels()).catch((e) => say(e.message));
    if (!leave) { setOpenId(c.id); setDrawer(false); }
  };
  // (asked inline in the channel dialog: "Delete for everyone?")
  const removeChannel = async () => {
    if (!open) return;
    setDialog(null);
    await api(`/api/channels/${open.id}`, "DELETE").catch((e) => say(e.message));
  };
  /** Your new name (edited in place in your profile). Throws with the reason when it can't be used. */
  const changeName = async (name: string) => {
    name = name.trim();
    if (!name || name === me) return;
    await api("/api/name", "POST", { name });
    reloadHere();
  };

  const joiningHere = (id: number) => voice.channelId === id && voice.state === "connecting";
  const voiceList = (id: number): { id: string; name: string; me: boolean; muted: boolean; sharing: boolean; camera: boolean; speaking: boolean; joining?: boolean }[] => {
    const list = voice.channelId === id && voice.people.length
      ? voice.people.map((p) => ({ id: p.id, name: p.name, me: p.me, muted: p.muted, sharing: p.sharing, camera: !!p.video, speaking: p.speaking }))
      : (presence[id] ?? []).map((p) => ({ ...p, me: p.name === me, speaking: false }));
    // joining: show yourself straight away (faded), so it's clear something is happening
    return joiningHere(id) && !list.some((p) => p.me) ? [...list, { id: "joining", name: me, me: true, muted: false, sharing: false, camera: false, speaking: false, joining: true }] : list;
  };

  // Someone's card (rank and numbers; volume for people in your call): a click on any name, or the ⋯.
  const [pmenu, setPmenu] = useState<{ name: string; at: DOMRect } | null>(null);
  const pmClose = useCallback(() => setPmenu(null), []);
  const canVolume = (c: Channel, p: { me: boolean }) => voice.channelId === c.id && !p.me;
  const openMenu = (e: React.MouseEvent, name: string) => {
    e.stopPropagation();
    const li = (e.currentTarget as HTMLElement).closest("li") ?? (e.currentTarget as HTMLElement);
    const at = li.getBoundingClientRect();
    setPmenu((m) => (m?.name === name ? null : { name, at }));
  };

  return (
    <div className={"app" + (drawer ? " drawer-open" : "")}
      onTouchStart={(e) => { const t = e.touches[0]; swipe.current = { x: t.clientX, y: t.clientY }; }}
      onTouchEnd={(e) => {   // phones: swipe right for the channels, left to close them
        const s0 = swipe.current, t = e.changedTouches[0]; swipe.current = null;
        if (!s0 || innerWidth > 760 || (e.target as Element).closest?.("input, textarea, .screen, .stage, .msg-sheet")) return;
        const dx = t.clientX - s0.x, dy = t.clientY - s0.y;
        if (Math.abs(dx) > 70 && Math.abs(dy) < 50) setDrawer(dx > 0);
      }}>
      <aside className="sidebar">
        <div className="brand"><span className="logo" role="img" aria-label={site().name} /> {site().name}<WhatsNew version={version} /></div>
        <nav className="channels" aria-label="Channels">
          {channels.filter((c) => c.invitedBy).map((c) => (
            <div key={"inv" + c.id} className="added-card" role="status">
              <span><b>{c.invitedBy}</b> added you to <b><Icon name="lock" size={12} /> {c.name}</b></span>
              <div><button className="btn primary" onClick={() => seenInvite(c)}>Open</button><button className="btn" onClick={() => seenInvite(c, true)}>Leave it</button></div>
            </div>
          ))}
          {(guest ? [{ key: "guest", title: "Your room", list: channels, add: null, addLabel: "", empty: "" }] : [
            // Each section has its own + on the right of its heading: the site's own channels (site owner only),
            // Community (public, anyone with an account) and Private. Guests are told they need an account.
            { key: "house", title: "Channels", list: channels.filter((c) => c.kind === "public" && c.house), add: siteOwner ? "new" as const : null, addLabel: "New channel", empty: "" },
            { key: "community", title: "Community", list: channels.filter((c) => c.kind === "public" && !c.house), add: "new" as const, addLabel: "New community channel", empty: "Public channels people here make: anyone can join." },
            { key: "private", title: "Private", list: channels.filter((c) => c.kind === "private"), add: "new-private" as const, addLabel: "New private channel", empty: "Your own, just for people you add." },
          ] as { key: string; title: string; list: Channel[]; add: "new" | "new-private" | null; addLabel: string; empty: string }[]).map((g) => (g.list.length > 0 || g.add) && (
            <div key={g.key} className="ch-group">
              <div className="ch-sec"><span>{g.title}</span>
                {g.add && <button className="icon-btn" title={g.addLabel} aria-label={g.addLabel} onClick={() => newChannel(g.add!)}><Icon name="plus" size={14} /></button>}</div>
              {g.list.length === 0 && g.empty && <p className="ch-empty">{g.empty}</p>}
          {g.list.map((c) => {
            const inAnyVoice = new Set([...Object.values(presence).flat().map((p) => p.name), ...(voice.channelId !== null ? voice.people.map((p) => p.name) : [])]);
            const people = voiceList(c.id);
            const inVoice = new Set(people.map((p) => p.name));
            const reading = (viewers[c.id] ?? []).filter((n) => !inVoice.has(n) && !inAnyVoice.has(n));   // in voice somewhere: shown there only
            return (
              <div key={c.id} className="channel-block">
                <div className={"channel" + (c.id === open?.id ? " active" : "")}>
                  <button className="channel-name" onClick={() => openRoom(c)}>
                    <ChannelIcon c={c} /><span className="label" style={c.color ? { color: c.color } : undefined}>{c.name}</span>
                    {recs[c.id] && <span className="rec-tag" title={`Being recorded (started by ${recs[c.id].by})`}><i className="rec-dot" />REC</span>}
                    {c.kind === "private" && <span className="lock open" title={c.watching ? "Private: you're looking in" : "Private"}><Icon name={c.watching ? "eye" : "lock"} size={13} /></span>}
                    {c.kind === "public" && !c.house && c.owner && <small className="ch-owner">{c.owner === me ? "yours" : `${c.owner}'s`}</small>}
                    {mentioned[c.id] && c.id !== open?.id ? <span className="badge at" title="You were mentioned">@</span>
                      : !!unread[c.id] && c.id !== open?.id && <span className="badge">{unread[c.id]}</span>}
                  </button>
                  {voice.channelId !== c.id && c.allow.voice && !c.watching && (
                    <button className="icon-btn join-mini" title={`Join voice in #${c.name}`} aria-label={`Join voice in ${c.name}`} onPointerEnter={warmVoice}
                      disabled={voice.state === "connecting"}
                      onClick={() => { setOpenId(c.id); setDrawer(false); if (c.access) void voice.join(c.id); }}><Icon name="speaker" size={16} /></button>
                  )}
                </div>
                {people.length + reading.length > 0 && (
                  <ul className="voice-people">
                    {people.map((p) => (
                      <li key={p.id} title={p.joining ? "Joining…" : canVolume(c, p) ? `${p.name}: card, volume and mute` : `${p.name}: in voice`}
                        className={"has-menu" + (pmenu?.name === p.name ? " open" : "") + (p.joining ? " joining" : "")} onClick={(e) => { if (!p.joining) openMenu(e, p.name); }}>
                        <Avatar name={p.name} size={20} speaking={p.speaking && !p.muted} />
                        <span className="label">{p.name}{p.joining ? " · joining…" : p.me ? " (you)" : ""}</span>
                        {p.joining ? <span className="spinner small" aria-hidden="true" /> : <Badge rank={ranks[p.name]} />}
                        {voice.channelId === c.id && voice.volumes[p.name]?.m && <span title="Muted for you"><Icon name="headOff" size={14} /></span>}
                        {p.sharing && <span className="live">LIVE</span>}
                        {p.camera && <span className="cam-on" title="Camera on"><Icon name="cam" size={14} /></span>}
                        {p.muted && <Icon name="micOff" size={14} />}
                        {canVolume(c, p) && <button className="more" onClick={(e) => openMenu(e, p.name)} aria-label={`Volume and mute for ${p.name}`} aria-expanded={pmenu?.name === p.name}><Icon name="more" size={16} /></button>}
                      </li>
                    ))}
                    {reading.map((n) => (
                      <li key={"r:" + n} className={"reading has-menu" + (pmenu?.name === n ? " open" : "")} title={`${n}: reading the chat (not in voice)`}
                        onClick={(e) => openMenu(e, n)}>
                        <Avatar name={n} size={20} />
                        <span className="label">{n}{n === me ? " (you)" : ""}</span>
                        <Badge rank={ranks[n]} />
                        <Icon name="chat" size={13} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
            </div>
          ))}
        </nav>
        {/* The app download sits at the bottom of the sidebar, above the call and your name. */}
        {getApp && !guest && <div className="get-app-row">
          {getApp?.soon && <button className="add-channel get-app soon" onClick={() => say(`The Mac app is coming soon. Until then, ${site().name} works right here in the browser.`)}>
            <Icon name="download" size={16} /> Mac app<span className="soon-tag">SOON</span></button>}
          {getApp && !getApp.soon && <a className="add-channel get-app" href={getApp.href} download
            title={`The ${site().name} app: push to talk in games, who-joined pop-ups over the game, starts with your computer`}
            onClick={() => { try { localStorage.setItem("lvc:gotApp", "1"); } catch {} setGotApp(true); }}>
            <Icon name="download" size={16} /> {getApp.label}{!gotApp && <span className="new-tag">NEW</span>}</a>}
        </div>}

        {siteOwner && <UpdateNote />}
        {voice.channelId !== null && (
          <div className="voice-panel">
            <div className="voice-status">
              <b className={voice.state === "connected" ? "ok" : "warn"}>{voice.state !== "connected" ? (voice.state === "connecting" ? "Connecting…" : "Reconnecting…")
                : voice.onlyFor === "screen" ? "Sharing your screen" : voice.onlyFor === "camera" ? "Camera on" : voice.onlyFor === "watch" ? "Watching" : "Voice connected"}</b>
              <button className="link" onClick={() => { setOpenId(voice.channelId!); setDrawer(false); }}>#{callChannel?.name}</button>
            </div>
            <VoiceButtons voice={voice} allow={callChannel?.allow} rec={recCtl} onSettings={openSettingsAt} />
          </div>
        )}
        <div className="me">
          {guest ? <div className="me-btn guest-me" title="You're a guest in this room">
            <Avatar name={me} size={30} /><span className="label">{me}</span><span className="guest-tag">Guest</span></div>
          : <button className="me-btn" onClick={() => setProfile(true)} title="Your profile: picture, name, account and rank" aria-label="Your profile">
            <Avatar name={me} size={30} />
            <span className="label">{me}</span>
            <Badge rank={ranks[me]} />
          </button>}
          {siteOwner && <button className="icon-btn owner-btn" onClick={() => setOwnerPage(true)} title="Site owner: channels and reports" aria-label="Site owner">
            <Icon name="shield" size={18} />{openReports > 0 && <span className="dot-badge">{openReports}</span>}</button>}
          <button className="icon-btn" onClick={() => setSettings(true)} title="Settings: sound, push to talk and theme" aria-label="Settings"><Icon name="gear" size={18} /></button>
        </div>
      </aside>
      <div className="scrim" onClick={() => setDrawer(false)} />

      <main className="main">
        {termsBar && (
          <div className="terms-bar" role="status">
            <Icon name="shield" size={16} />
            <span>We&apos;ve written down the <a href="/terms" target="_blank">terms of use</a> and <a href="/rules" target="_blank">house rules</a>. Using {site().name} means you agree to them.</span>
            <button className="btn primary" onClick={agree}>OK</button>
          </div>
        )}
        <header className="topbar">
          <button className="icon-btn only-phone" onClick={() => setDrawer(true)} aria-label="Channels"><Icon name="menu" /></button>
          <h1>{open ? <><ChannelIcon c={open} size={18} />{open.name}{open.kind === "private" && <span className="lock"><Icon name="lock" size={14} /></span>}</> : site().name}</h1>
          {!online && <span className="offline">offline, reconnecting…</span>}
          <div className="spacer" />
          {open?.kind === "private" && <button className="icon-btn people-btn" onClick={() => setMembers(true)} title={`People in ${open.name}`} aria-label="People"><Icon name="people" /><span>{open.members}</span></button>}
          {open?.kind === "public" && (copied
            ? <span className="copied" role="status"><Icon name="check" size={16} /> Copied</span>
            : <button className="icon-btn" onClick={invite} title={`Invite someone to #${open.name}`} aria-label="Invite"><Icon name="invite" /></button>)}
          {open?.access && open.mine && <button className="icon-btn" onClick={() => setDialog("edit")} title={`Edit #${open.name}`} aria-label="Edit channel"><Icon name="pencil" /></button>}
          {open && !guest && <button onClick={leaveChannel} title={inCallHere ? `Leave #${open.name} and its voice` : `Leave #${open.name}`} aria-label="Leave channel" className="icon-btn leave-btn"><Icon name="leave" size={18} /><span>Leave</span></button>}
        </header>
        {voice.channelId !== null && (
          <div className="callbar only-phone-flex">
            <button className="link" onClick={() => setOpenId(voice.channelId!)}>
              <b className={voice.state === "connected" ? "ok" : "warn"}>{voice.state === "connected" ? "In voice" : "Connecting…"}</b> #{callChannel?.name}
            </button>
            <VoiceButtons voice={voice} allow={callChannel?.allow} rec={recCtl} onSettings={openSettingsAt} />
            <button className="icon-btn" onClick={() => setSettings(true)} aria-label="Settings"><Icon name="gear" size={18} /></button>
          </div>
        )}
        {toast && <div className="toast" role="status">{toast}</div>}
        {inviteUrl && (
          <div className="invite-box" role="dialog" aria-label="Invite link">
            <span>Copy this invite link</span>
            <input readOnly value={inviteUrl} autoFocus onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
            <button className="icon-btn" onClick={() => setInviteUrl("")} aria-label="Close"><Icon name="x" size={16} /></button>
          </div>
        )}
        {newVersion && voice.channelId !== null && (
          <div className="update-bar" role="status">
            <span><b>{site().name} was updated.</b> It reloads when you leave the call.</span>
            <button className="btn primary" onClick={reloadHere}>Reload now</button>
          </div>
        )}
        {update && (
          <div className="update-bar" role="status">
            <span><b>{site().name} {update}</b> is ready.{voice.channelId !== null && " (After your call is fine.)"}</span>
            <button className="btn primary" onClick={() => desktop()?.restartToUpdate?.()}>Restart now</button>
            <button className="icon-btn" onClick={() => setUpdate("")} aria-label="Later"><Icon name="x" size={16} /></button>
          </div>
        )}
        {pmenu && (
          <PersonMenu name={pmenu.name} at={pmenu.at} onClose={pmClose}
            volume={voice.people.some((x) => x.name === pmenu.name && !x.me) ? {
              vol: voice.volumes[pmenu.name] ?? { v: 1, m: false },
              sharing: voice.people.some((x) => x.name === pmenu.name && x.sharing),
              onChange: (v) => voice.setVolumeOf(pmenu.name, v),
            } : undefined} />
        )}
        {profile && <Profile me={me} account={account} onClose={() => setProfile(false)} onChangeName={changeName} />}
        {settings && <Settings me={me} account={account} voice={voice} version={version} guest={!!guest} owner={siteOwner} onClose={() => setSettings(false)} />}
        {voice.error && <p className="error banner">{voice.error}</p>}
        {voice.shareNote && (
          <div className="share-note" role="status">
            <Icon name="speaker" size={18} />
            <p>{voice.shareNote === "window"
              ? <>Your screen is shared <b>without sound</b>: browsers can&apos;t take sound from a single window. For game sound, share your <b>entire screen</b> and switch on &ldquo;Share system audio&rdquo;.</>
              : <>Your screen is shared <b>without sound</b>: &ldquo;Share system audio&rdquo; was off in the browser&apos;s picker (on a Mac the browser may not offer it).</>}</p>
            <button className="btn primary" onClick={() => void voice.reshareWithSound()}>Share again with sound</button>
            <button className="icon-btn" onClick={voice.dismissShareNote} aria-label="Dismiss"><Icon name="x" size={16} /></button>
          </div>
        )}
        {open && inCallHere && voice.state === "connecting" && (
          <div className="voicebar joining" role="status"><span className="spinner" aria-hidden="true" /><span className="who"><b>Joining voice…</b> {voice.mics.length === 0 ? "allow the microphone if your browser asks" : ""}</span></div>
        )}
        {open?.kind === "private" && (
          <div className={"private-strip" + (open.watching ? " watching" : "")}>
            <Icon name={open.watching ? "eye" : "lock"} size={13} />
            {open.watching ? <span>You&apos;re looking in as the site owner: members see you here, and you can&apos;t write.</span>
              : <span>Private · {open.members} {open.members === 1 ? "person" : "people"} · the site owner can look in to keep things within the <button className="link" onClick={() => setMembers(true)}>house rules</button></span>}
          </div>
        )}
        {joinNote && !account && (
          <div className="private-strip join"><Icon name="lock" size={13} /><span>You&apos;re invited to <b>{joinNote}</b>: sign in or join to go in.</span>
            <button className="btn primary" onClick={() => setProfile(true)}>Sign in or join</button></div>
        )}
        {open && recs[open.id] && <RecBanner rec={recs[open.id]} onStop={open.watching || recs[open.id].by !== me ? undefined : () => setRecording(open.id, false)} />}
        {open?.access && open.allow.voice && !inCallHere && !open.watching && (() => {
          // The voice bar: who's talking in this channel, and the way in.
          // Besides talking: share your screen or camera, or watch someone's, with your mic off (switch it on any time).
          const list = voiceList(open.id), inVoice = list.map((p) => p.name);
          const sharer = list.find((p) => p.sharing && !p.me)?.name;
          const elsewhere = voice.channelId !== null, busy = voice.state === "connecting";
          return (
            <div className={"voicebar" + (inVoice.length ? " busy" : "")}>
              <Icon name="speaker" size={18} />
              <span className="who">
                <b>Voice</b> · {inVoice.length ? <>{inVoice.join(", ")} {inVoice.length === 1 ? "is" : "are"} in</> : "nobody yet"}
              </span>
              {sharer && <button className="btn" onPointerEnter={warmVoice} disabled={busy} onClick={() => voice.join(open.id, { mic: false })}
                title={`Watch ${sharer}'s screen with your mic off`}><Icon name="eye" size={16} /><span className="hide-small">Watch</span></button>}
              {open.allow.screen && voice.canShare && <button className="icon-btn vb-extra" onPointerEnter={warmVoice} disabled={busy}
                onClick={(e) => (canPickInPage() ? setTopPick(topPick ? null : e.currentTarget) : voice.join(open.id, { mic: false, then: "screen" }))}
                title="Share your screen (your mic stays off)" aria-label="Share your screen" aria-expanded={!!topPick}><Icon name="screen" size={18} /></button>}
              {topPick && <SharePicker anchor={topPick} onClose={() => setTopPick(null)} onShare={() => voice.join(open.id, { mic: false, then: "screen" })} />}
              {open.allow.camera && <button className="icon-btn vb-extra" onPointerEnter={warmVoice} disabled={busy}
                onClick={() => voice.join(open.id, { mic: false, then: "camera" })} title="Turn on your camera (your mic stays off)" aria-label="Turn on your camera"><Icon name="cam" size={18} /></button>}
              <button className="btn primary" onPointerEnter={warmVoice} disabled={busy} onClick={() => voice.join(open.id)}>{elsewhere ? "Switch here" : "Join voice"}</button>
            </div>
          );
        })()}
        {/* the call and the chat: side by side on wide screens (call on the right), the call on top on narrow ones */}
        {(() => {
          // only with something to watch (a screen or a camera); voice alone stays the small row on top
          const side = wide && inCallHere && voice.state !== "connecting" && (voice.screens.length > 0 || voice.people.some((p) => p.video));
          return <div className={"split" + (side ? " side" : "")}>
        {inCallHere && voice.state !== "connecting" && <Stage voice={voice} side={side} />}
        {!open && (
          <div className="no-channel">
            <p>You're not in any channel.</p>
            <p className="muted">Pick one{channels.length ? "" : " (or make one)"} to chat or talk.</p>
            <button className="btn" onClick={invite}>{copied ? <><Icon name="check" size={18} /> Link copied</> : <><Icon name="invite" size={18} /> Invite a friend</>}</button>
            <div className="pick">
              {channels.map((c) => (
                <button key={c.id} className="btn" onClick={() => openRoom(c)}><ChannelIcon c={c} />{c.name}{!!unread[c.id] && <span className="badge">{unread[c.id]}</span>}</button>
              ))}
            </div>
          </div>
        )}
        {open && <Chat channelId={open.id} channelName={open.name} messages={msgs[open.id] ?? []} onOlder={loadOlder} hasOlder={!!older[open.id]} canWrite={open.allow.chat && !open.watching}
          watching={open.watching}
          me={me} names={[...(viewers[open.id] ?? []), ...voiceList(open.id).map((p) => p.name)]} />}
        </div>;
        })()}
        {dialog && <ChannelDialog channel={dialog === "edit" ? open : undefined} startKind={dialog === "new-private" ? "private" : "public"} onClose={() => setDialog(null)} onSaved={saved} onDelete={removeChannel} />}
        {members && open?.kind === "private" && <Members channel={open} me={me} onClose={() => setMembers(false)} onLeft={() => { setMembers(false); if (inCallHere) void voice.leave(); setOpenId(0); void loadChannels(); }} />}
        {recConfirm && callChannel && (() => {
          const names = voice.people.map((p) => (p.me ? "you" : p.name));
          return <AskDialog title="Record this call?" yes="Start recording" danger onClose={() => setRecConfirm(false)}
            onYes={() => { setRecConfirm(false); setRecording(callChannel.id, true); }}>
            Everyone in the call ({names.join(", ")}) sees a red Recording sign, and people who join later are asked before they connect.
            Voices only. {site().scribe ? "The recording and a written transcript go" : "The recording goes"} into #{callChannel.name}&apos;s chat and {site().scribe ? "are" : "is"} deleted after 30 days.
          </AskDialog>;
        })()}
        {voice.recAsk && (() => {
          const ch = channels.find((c) => c.id === voice.recAsk!.channel), mins = Math.round((Date.now() - voice.recAsk.rec.started) / 60000);
          return <AskDialog title="This call is being recorded" dot yes="Join anyway" no="Don't join" onClose={() => voice.answerRec(false)} onYes={() => voice.answerRec(true)}>
            {voice.recAsk.rec.by} started a recording in #{ch?.name ?? "this channel"} {mins < 2 ? "just now" : `${mins} minutes ago`}. If you join, your voice is recorded{site().scribe ? " and written down" : ""}.
            The recording stays in the channel&apos;s chat for 30 days.
          </AskDialog>;
        })()}
        {ownerPage && <OwnerPage tick={reportsTick} onClose={() => setOwnerPage(false)} onOpen={(id) => { setOwnerPage(false); setOpenId(id); setDrawer(false); }} />}
      </main>
    </div>
  );
}

function VoiceButtons({ voice, allow, rec, onSettings }: { voice: ReturnType<typeof useVoice>; allow?: Channel["allow"]; rec?: { on: boolean; by: string | null; toggle: () => void };
  onSettings: (tab: "voice" | "video") => void }) {
  // The little arrow on the mic and camera buttons (or a right-click on them): pick the device right here.
  const [dev, setDev] = useState<"mic" | "cam" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!dev) return;
    void voice.refreshDevices();
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setDev(null); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setDev(null); };
    addEventListener("pointerdown", out); addEventListener("keydown", k);
    return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", k); };
  }, [dev]); // eslint-disable-line react-hooks/exhaustive-deps
  const more = (which: "mic" | "cam", label: string) => (
    <button className={"ctl-more" + (dev === which ? " open" : "")} onClick={(e) => { e.stopPropagation(); setDev(dev === which ? null : which); }}
      title={label} aria-label={label} aria-expanded={dev === which}><Icon name="up" size={11} /></button>
  );
  const ctx = (which: "mic" | "cam") => (e: React.MouseEvent) => { e.preventDefault(); setDev(which); };
  return (
    <div className="voice-buttons" ref={box}>
      {dev && <DeviceMenu voice={voice} which={dev} onClose={() => setDev(null)} onSettings={(t) => { setDev(null); onSettings(t); }} />}
      <div className="ctl-wrap" data-dev="mic" onContextMenu={ctx("mic")}>
      {voice.talkMode === "ptt"
        ? <button className={"ctl" + (voice.muted ? " off" : voice.talking ? " active" : "")} onClick={voice.toggleMute}
            title={voice.muted ? "Push to talk is off: click to switch it on" : `Push to talk: hold ${keyLabel(voice.pttKey)} (click to switch it off)`}
            aria-label={voice.muted ? "Switch push to talk on" : "Switch push to talk off"} aria-pressed={voice.muted}><Icon name={voice.muted ? "micOff" : "mic"} />{!voice.muted && <span className="ptt-tag">PTT</span>}</button>
        : <button className={"ctl" + (voice.muted ? " off" : "")} onClick={voice.toggleMute} title={voice.muted ? "Unmute" : "Mute"} aria-label={voice.muted ? "Unmute" : "Mute"} aria-pressed={voice.muted}><Icon name={voice.muted ? "micOff" : "mic"} /></button>}
        {more("mic", "Microphone and speakers")}
      </div>
      <button className={"ctl" + (voice.deafened ? " off" : "")} onClick={voice.toggleDeafen} title={voice.deafened ? "Hear again" : "Deafen (hear nothing)"} aria-label="Deafen" aria-pressed={voice.deafened}><Icon name={voice.deafened ? "headOff" : "head"} /></button>
      {allow?.camera !== false && <div className="ctl-wrap" data-dev="cam" onContextMenu={ctx("cam")}>
        <button className={"ctl" + (voice.camera ? " active" : "")} onClick={voice.toggleCamera} title={voice.camera ? "Turn camera off" : "Turn camera on"} aria-label="Camera" aria-pressed={voice.camera}><Icon name={voice.camera ? "cam" : "camOff"} /></button>
        {more("cam", "Choose a camera")}
      </div>}
      {voice.canShare && allow?.screen !== false && <ShareButton voice={voice} />}
      {rec && <button className={"ctl rec" + (rec.on ? " on" : "") + (rec.by ? " theirs" : "")} onClick={rec.toggle} title={rec.on ? (rec.by ? `Being recorded by ${rec.by}: only they can stop it` : "Stop and save the recording (it goes into the chat)") : "Record this call (voices only)"}
        aria-label={rec.on ? (rec.by ? `Recording, started by ${rec.by}` : "Stop and save the recording") : "Record this call"} aria-pressed={rec.on}><Icon name={rec.on && !rec.by ? "recStop" : "rec"} /></button>}
      <button className="ctl hang" onClick={voice.leave} title="Leave voice" aria-label="Leave voice"><Icon name="leave" /></button>
    </div>
  );
}

// Share: ask what. A window (the game) never comes with sound in a browser; the entire screen does (Windows, with
// "Share system audio" on). While sharing, the same menu shares another screen next to it (two monitors) or stops.
function ShareButton({ voice }: { voice: ReturnType<typeof useVoice> }) {
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setMenu(false); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    addEventListener("pointerdown", out); addEventListener("keydown", k);
    return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", k); };
  }, [menu]);
  const go = (kind: "window" | "screen") => { setMenu(false); void voice.addShare(kind); };
  // the app's own picker: straight away when nothing is shared yet; while sharing, after "Share another"
  const [pick, setPick] = useState(false);
  useEffect(() => { if (!menu) setPick(false); }, [menu]);
  const n = voice.myShares;
  const [q, setQ] = useState<ShareQuality>("720");
  useEffect(() => { setQ(loadShareQuality()); }, []);
  const btn = useRef<HTMLButtonElement>(null), menuBox = useRef<HTMLDivElement>(null);
  const inApp = canPickInPage();
  // the little pointer from the menu down to the button
  useLayoutEffect(() => {
    const m = menuBox.current, b = btn.current;
    if (!menu || !m || !b) return;
    const r = b.getBoundingClientRect(), mr = m.getBoundingClientRect();
    m.style.setProperty("--nub-x", `${r.left + r.width / 2 - mr.left}px`);
  }, [menu]);
  return (
    <div className="share-wrap" ref={box}>
      <button ref={btn} className={"ctl" + (voice.sharing ? " active" : "")} onClick={() => setMenu((m) => !m)}
        title={voice.sharing ? "Share another screen, or stop sharing" : "Share your screen"} aria-label="Share screen" aria-pressed={voice.sharing} aria-expanded={menu}>
        <Icon name="screen" />{n > 1 && <span className="share-count">{n}</span>}</button>
      {menu && inApp && (!voice.sharing || pick) && <SharePicker anchor={btn.current} onClose={() => setMenu(false)} onShare={(kind) => void voice.addShare(kind)} soundTaken={voice.screens.some((s) => s.me && s.sound)} />}
      {menu && (!inApp || (voice.sharing && !pick)) && (
        <div className="share-menu" role="menu" ref={menuBox}>
          {voice.sharing && <>
            <button role="menuitem" className="share-stop" onClick={() => { setMenu(false); void voice.stopShare(); }}><Icon name="x" size={18} />
              <span><b>{n > 1 ? `Stop sharing all ${n}` : "Stop sharing"}</b><small>{n > 1 ? "Each preview has its own Stop too" : "Your friends stop seeing it"}</small></span></button>
            <span className="share-sub">Share another, next to it</span>
          </>}
          {inApp
            ? <button role="menuitem" onClick={() => setPick(true)}><Icon name="screen" size={18} /><span><b>Another screen or window</b><small>Your second monitor, or a game window</small></span></button>
            : <>
              <button role="menuitem" onClick={() => go("window")}><Icon name="game" size={18} /><span><b>{voice.sharing ? "A game or window" : "Game or window"}</b><small>Just that window's picture, no sound</small></span></button>
              <button role="menuitem" onClick={() => go("screen")}><Icon name="speaker" size={18} /><span><b>{voice.sharing ? "Another entire screen" : "Entire screen with sound"}</b><small>{voice.sharing ? "Your second monitor: pick it in the list" : <>Game sound too: switch on &ldquo;Share system audio&rdquo;</>}</small></span></button>
            </>}
          <div className="share-q" role="group" aria-label="Sharpness">
            <span>Sharpness</span>
            {(["720", "1080", "1440", "max"] as const).map((x) => (
              <button key={x} aria-pressed={q === x} onClick={() => { saveShareQuality(x); setQ(x); }}
                title={x === "max" ? "Your screen's full size (uses the most data)" : `${x}p`}>{x === "max" ? "Max" : `${x}p`}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// The bubble above the call buttons: which mic (with its level) and speakers, or which camera. A pick applies at once.
function DeviceMenu({ voice, which, onSettings }: { voice: ReturnType<typeof useVoice>; which: "mic" | "cam"; onClose: () => void;
  onSettings: (tab: "voice" | "video") => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {   // the pointer at the button it came from
    const m = ref.current, b = m?.parentElement?.querySelector(`[data-dev="${which}"]`);
    if (!m || !b) return;
    const r = b.getBoundingClientRect(), mr = m.getBoundingClientRect();
    m.style.setProperty("--nub-x", `${r.left + r.width / 2 - mr.left}px`);
  }, [which]);
  const list = (title: string, items: { id: string; label: string }[], current: string, pick: (id: string) => void) => (
    <div className="dev-group" role="group" aria-label={title}>
      <span className="dev-title">{title}</span>
      {items.length === 0 ? <small className="dev-none">{which === "cam" ? "No camera found (or not allowed yet)." : "None found."}</small>
        : items.map((d) => {
          const on = d.id === current || (!current && (d.id === "default" || d === items[0]));
          return <button key={d.id} role="menuitemradio" aria-checked={on} className={on ? "on" : undefined} onClick={() => pick(d.id)}>
            <span className="dev-check">{on && <Icon name="check" size={15} />}</span><span className="dev-name">{tidyDevice(d.label, d.id) || "Unnamed"}</span></button>;
        })}
    </div>
  );
  return (
    <div className="share-menu dev-menu" role="menu" ref={ref} aria-label={which === "mic" ? "Microphone and speakers" : "Camera"}>
      {which === "mic" ? <>
        {list("Microphone", voice.mics, voice.micId, (id) => void voice.setMic(id))}
        {!voice.muted && <div className="dev-level"><Level voice={voice} /></div>}
        {voice.canPickSpeaker && list("Speakers", voice.speakers, voice.speakerId, (id) => void voice.setSpeaker(id))}
        <button className="dev-more" onClick={() => onSettings("voice")}><Icon name="gear" size={15} /><span>More voice settings</span></button>
      </> : <>
        {list("Camera", voice.cameras, voice.camId, (id) => void voice.setCam(id))}
        <button className="dev-more" onClick={() => onSettings("video")}><Icon name="gear" size={15} /><span>More video settings</span></button>
      </>}
    </div>
  );
}

// A short yes/no question in the middle of the screen.
function AskDialog({ title, children, yes, no = "Cancel", danger, dot, onYes, onClose }: { title: string; children: React.ReactNode; yes: string; no?: string;
  danger?: boolean; dot?: boolean; onYes: () => void; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  return (
    <>
      <div className="sheet-scrim dim" onClick={onClose} />
      <div className="dialog ask" role="alertdialog" aria-label={title}>
        <b>{dot && <i className="rec-dot" />}{title}</b>
        <p>{children}</p>
        <div className="ask-btns"><button className="btn" onClick={onClose}>{no}</button>
          <button className={"btn " + (danger ? "danger" : "primary")} autoFocus onClick={onYes}>{danger && <i className="rec-dot white" />}{yes}</button></div>
      </div>
    </>
  );
}

// For whoever runs this server: a new version of the software is out. "Later" hides it until the next one.
function UpdateNote() {
  const [u, setU] = useState<{ version: string; url: string } | null>(null);
  useEffect(() => {
    const look = () => void api<{ update: { version: string; url: string } | null }>("/api/update").then(({ update }) => {
      let later = ""; try { later = localStorage.getItem("lvc:updateLater") ?? ""; } catch {}
      setU(update && update.version !== later ? update : null);
    }).catch(() => {});
    look(); const t = setInterval(look, 6 * 3600_000);
    return () => clearInterval(t);
  }, []);
  if (!u) return null;
  return (
    <div className="added-card update-note" role="status">
      <span><b>New version {u.version}</b><br />Only you see this, as the owner of this server.</span>
      <div><a className="btn primary" href={u.url} target="_blank" rel="noreferrer">What&apos;s new</a>
        <a className="btn" href={`https://github.com/${PROJECT.repo}/blob/main/docs/install.md#update`} target="_blank" rel="noreferrer">How to update</a>
        <button className="btn" onClick={() => { try { localStorage.setItem("lvc:updateLater", u.version); } catch {} setU(null); }}>Later</button></div>
    </div>
  );
}

// The red line over a call that is being recorded: everyone with the channel open sees it.
function RecBanner({ rec, onStop }: { rec: { by: string; started: number }; onStop?: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((Date.now() - rec.started) / 1000));
  const t = `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ":" : ""}${String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;
  return (
    <div className="rec-banner" role="status">
      <i className="rec-dot" /><b>Recording · {t}</b><span>started by {rec.by} · voices only</span>
      {onStop && <button className="btn" onClick={onStop} title={`Stops recording and saves it into this chat${site().scribe ? "; the transcript follows" : ""}`}>Stop &amp; save</button>}
    </div>
  );
}
