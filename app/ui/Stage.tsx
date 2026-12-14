"use client";
// The call: people as tiles (a glow while they talk), their camera in it when it's on, and every
// screen share at once (each can be popped out into its own window or hidden). With cameras on and no screen, the tiles grow into a
// meeting grid (resizable, or Small: a row of little pictures); friends' cameras pop out like screens. Your own share is only a small preview.
import { useEffect, useRef, useState } from "react";
import type { Track } from "livekit-client";
import { Avatar, Icon } from "./icons";
import type { Voice, Screen, Person } from "./voice";
import { canPopOutWindow, floatVideo, popOut, type PopOut } from "./popout";

function fullscreen(el: (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null) {
  if (!el) return;
  if (el.requestFullscreen) void el.requestFullscreen().catch(() => {});
  else el.webkitEnterFullscreen?.();
}

function CamView({ p, onPopOut }: { p: Person; onPopOut?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current, t = p.video;
    if (!el || !t) return;
    t.attach(el);
    return () => { t.detach(el); };
  }, [p.video]);
  // Your own camera: just the mirror, no full screen (nothing to see there you don't already see).
  return (
    <>
      <video ref={ref} className={"cam" + (p.me ? " mirror" : "")} autoPlay playsInline muted onDoubleClick={p.me ? undefined : () => fullscreen(ref.current)} />
      {!p.me && onPopOut && <div className="screen-ctl">
        <button className="icon-btn" onClick={() => (canPopOutWindow() ? onPopOut() : void floatVideo(ref.current))} title="Pop out into its own window" aria-label={`Pop out ${p.name}'s camera`}><Icon name="popout" size={15} /></button>
        <button className="icon-btn" onClick={() => fullscreen(ref.current)} title="Full screen" aria-label={`${p.name}'s camera full screen`}><Icon name="expand" size={15} /></button>
      </div>}
    </>
  );
}

type Ctl = { popOut: () => void; hide: () => void; stop?: () => void; sound?: { off: boolean; toggle: () => void } };

function ScreenView({ s, ctl }: { s: Screen; ctl: Ctl }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    s.track.attach(el);
    return () => { s.track.detach(el); };
  }, [s.track]);
  const full = () => fullscreen(ref.current);
  const label = screenLabel(s);
  // what actually arrives (shown on hover): size, and frames per second measured from the video
  const [res, setRes] = useState("");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frames = 0, since = performance.now(), fps = 0, alive = true, handle = 0;
    const rvfc = (el as unknown as { requestVideoFrameCallback?: (f: () => void) => number }).requestVideoFrameCallback;
    const cb = rvfc ? (f: () => void) => rvfc.call(el, f) : null;
    const tick = () => { if (!alive) return; frames++; handle = cb ? cb(tick) : 0; };
    if (cb) handle = cb(tick);
    const t = setInterval(() => {
      const now = performance.now(); fps = Math.round((frames * 1000) / (now - since)); frames = 0; since = now;
      setRes(el.videoWidth ? `${el.videoWidth}×${el.videoHeight}${cb ? ` · ${fps} fps` : ""}` : "");
    }, 1000);
    return () => { alive = false; clearInterval(t); void handle; };
  }, [s.track]);
  return (
    <figure className={"screen" + (s.me ? " mine" : "")}>
      <video ref={ref} autoPlay playsInline muted={s.me || s.track.kind !== "video"} onDoubleClick={s.me ? undefined : full} />
      <figcaption>{s.me ? `${label} · preview` : label}</figcaption>
      {/* their screen's sound starts muted for you: always in sight, so nobody misses that there is sound */}
      {!s.me && ctl.sound?.off && <button className="screen-hear" onClick={ctl.sound.toggle} title="Their screen has sound. It starts muted for you: click to hear it (you always hear them talk)"
        aria-label={`Hear ${label}'s sound`}><Icon name="speakerOff" size={15} />Hear sound</button>}
      {res && <span className="screen-res" title="What reaches you right now">{res}</span>}
      <div className="screen-ctl">
        {/* Your own share: a preview only. Full screen or a pop-out of it would show your screen inside itself. */}
        {!s.me && <button className="icon-btn" onClick={() => (canPopOutWindow() ? ctl.popOut() : void floatVideo(ref.current))} title="Pop out into its own window" aria-label={`Pop out ${label}`}><Icon name="popout" size={17} /></button>}
        {!s.me && ctl.sound && !ctl.sound.off && <button className="icon-btn" onClick={ctl.sound.toggle} title="Mute their screen's sound (just for you; you still hear them talk)"
          aria-label={`Mute ${label}'s sound`}><Icon name="speaker" size={17} /></button>}
        {!s.me && <button className="icon-btn" onClick={full} title="Full screen" aria-label="Full screen"><Icon name="expand" size={17} /></button>}
        {s.me
          ? <>{/* your own: say what each does, so hiding the preview isn't mistaken for stopping the share */}
              <button className="pill-btn" onClick={ctl.hide} title="Hide the preview (you keep sharing)">Hide</button>
              {ctl.stop && <button className="pill-btn stop" onClick={ctl.stop} title={s.of > 1 ? "Stop sharing this one (the others keep going)" : "Stop sharing your screen"}>Stop sharing</button>}
            </>
          : <button className="icon-btn" onClick={ctl.hide} title="Hide (they keep sharing; you stop hearing its sound too)" aria-label={`Hide ${label}`}><Icon name="x" size={17} /></button>}
      </div>
    </figure>
  );
}

// "Your screen", "Ana's screen", and a number when someone shares more than one ("Ana's screen 2").
const screenLabel = (s: Screen) => (s.me ? "Your screen" : `${s.name}'s screen`) + (s.of > 1 ? ` ${s.n}` : "");

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} };
const CHAT_MIN = 200;   // the chat keeps at least this much room (px) below the call

/** side: wide windows, where the call is a column on the right of the chat (its width dragged at its left edge). */
export function Stage({ voice, side = false }: { voice: Voice; side?: boolean }) {
  // Every screen being shared shows at once. Each can be hidden (a chip brings it back) or popped out
  // into its own window. Your own share shows as a small preview (so you can see it is going out); ✕ hides it.
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  // Pop-outs by key: "s:<who>" for a screen, "c:<who>" for a camera.
  const [popped, setPopped] = useState<Record<string, true>>({});
  const pops = useRef(new Map<string, PopOut>());
  const unpop = (key: string) => setPopped(({ [key]: _, ...rest }) => rest);
  // The call's height, dragged (one for screens, one for cameras), and cameras Small; all remembered on this device.
  const [hScreen, setHScreen] = useState(0), [hCam, setHCam] = useState(0), [small, setSmall] = useState(false);
  const [w, setW] = useState(0);   // the column's width when it is on the side (0 = the default)
  useEffect(() => { setHScreen(Number(get("lvc:stageH")) || 0); setHCam(Number(get("lvc:stageHcam")) || 0); setSmall(get("lvc:camSmall") === "1"); setW(Number(get("lvc:sideW")) || 0); }, []);

  const isHidden = (sc: Screen) => hidden.has(sc.id);
  const shown = voice.screens.filter((sc) => !isHidden(sc) && !popped["s:" + sc.id]);
  const visible = shown.filter((sc) => !sc.me);
  const mine = shown.filter((sc) => sc.me);
  const tucked = voice.screens.filter((sc) => isHidden(sc) || popped["s:" + sc.id]);
  const hasScreen = visible.length > 0;
  const anyCam = voice.people.some((p) => p.video);
  const grid = anyCam && !hasScreen && !small;
  const sized = hasScreen || grid;
  const h = hasScreen ? hScreen : hCam;

  // Keep pop-outs in step: new track -> swap it in; share ended or camera off -> say so and close.
  useEffect(() => {
    for (const [key, po] of pops.current) {
      const who = key.slice(2);
      const t = key.startsWith("s:") ? voice.screens.find((x) => x.id === who)?.track : voice.people.find((x) => x.id === who)?.video;
      if (t) po.setTrack(t);
      else { po.ended(); pops.current.delete(key); unpop(key); }
    }
  }, [voice.screens, voice.people]);
  // Leaving the call closes them.
  useEffect(() => () => { for (const po of pops.current.values()) po.close(); pops.current.clear(); }, []);

  const doPopOut = (key: string, title: string, track: Track, opts?: Parameters<typeof popOut>[4]) => {
    const was = pops.current.get(key);
    if (was && !was.win.closed) { was.win.focus(); return; }
    const po = popOut(key.replace(":", "-"), title, track, () => { pops.current.delete(key); unpop(key); }, opts);
    if (!po) return;
    pops.current.set(key, po);
    setPopped((x) => ({ ...x, [key]: true }));
  };
  const popScreen = (sc: Screen) => doPopOut("s:" + sc.id, screenLabel(sc), sc.track);
  const popCam = (p: Person) => p.video && doPopOut("c:" + p.id, `${p.name}'s camera`, p.video, { endText: "Their camera is off.", width: 640, height: 360 });
  const bringBack = (key: string) => pops.current.get(key)?.close();
  // Their screen's sound: muted for you until you switch it on here ("Hear sound"); back off with the same button.
  // Its level is the "Screen sound" in their menu: switching on with that at 0 brings it back to where it was.
  const soundWas = useRef<Record<string, number>>({});
  const screenSound = (sc: Screen) => {
    if (!sc.sound) return undefined;
    const cur = voice.volumes[sc.name] ?? { v: 1, m: false }, level = cur.s ?? 1;
    const off = !voice.screenSoundOn.has(sc.id) || level === 0;
    return { off, toggle: () => {
      if (off) {
        if (level === 0) voice.setVolumeOf(sc.name, { ...cur, s: soundWas.current[sc.name] || 1 });
        voice.setScreenSound(sc.id, true);
      } else voice.setScreenSound(sc.id, false);
    } };
  };
  // Not watching, not hearing: a hidden screen's sound stops for you, and comes back with the screen (a pop-out still plays).
  useEffect(() => { for (const sc of voice.screens) if (!sc.me && sc.sound) voice.setScreenHidden(sc.id, hidden.has(sc.id)); }, [hidden, voice.screens, voice]);
  const screensNow = useRef(voice.screens); screensNow.current = voice.screens;
  const unhide = useRef(voice.setScreenHidden); unhide.current = voice.setScreenHidden;
  useEffect(() => () => { for (const sc of screensNow.current) unhide.current(sc.id, false); }, []);   // the call view closes: nothing stays hidden
  const hide = (sc: Screen) => setHidden((x) => new Set(x).add(sc.id));
  const show = (sc: Screen) => {
    const po = pops.current.get("s:" + sc.id);
    if (po) { po.close(); return; }
    setHidden((x) => { const n = new Set(x); n.delete(sc.id); return n; });
  };

  // Drag the bottom edge to give the screens or cameras more or less room; the chat always keeps CHAT_MIN.
  const box = useRef<HTMLElement>(null);
  const [maxH, setMaxH] = useState(0);
  useEffect(() => {
    const parent = box.current?.parentElement;
    if (!parent) return;
    const fit = () => setMaxH(Math.max(140, parent.clientHeight - (box.current?.offsetTop ?? 0) - CHAT_MIN));
    fit();
    const ro = new ResizeObserver(fit); ro.observe(parent);
    return () => ro.disconnect();
  }, [sized]);
  const key = hasScreen ? "lvc:stageH" : "lvc:stageHcam", setH = hasScreen ? setHScreen : setHCam;
  const drag = (e: React.PointerEvent) => {
    const el = box.current;
    if (!el) return;
    e.preventDefault();
    const top = el.getBoundingClientRect().top;
    const move = (ev: PointerEvent) => setH(Math.max(120, Math.min(maxH || 2000, ev.clientY - top)));
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up);
      setH((v) => { put(key, String(v)); return v; });
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  // On the side: drag the left edge to make the call wider or narrower; the chat keeps at least 320 px.
  const dragSide = (e: React.PointerEvent) => {
    const el = box.current;
    if (!el) return;
    e.preventDefault();
    const right = el.getBoundingClientRect().right, room = (el.parentElement?.clientWidth ?? 1200) - 320;
    const move = (ev: PointerEvent) => setW(Math.round(Math.max(260, Math.min(room, right - ev.clientX))));
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up);
      setW((v) => { put("lvc:sideW", String(v)); return v; });
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  const toggleSmall = () => setSmall((v) => { put("lvc:camSmall", v ? null : "1"); return !v; });
  const flexH = h && maxH ? Math.min(h, maxH) : h;

  return (
    <section ref={box} className={"stage" + (side ? " side" : "") + (hasScreen ? " has-screen" : grid ? " has-video" : anyCam ? " cams-small" : "")} aria-label="Voice"
      style={side ? (w ? { flex: `0 0 ${w}px` } : undefined) : sized ? (flexH ? { flex: `0 0 ${flexH}px` } : { maxHeight: maxH ? `${maxH}px` : undefined }) : undefined}>
      {side && <div className="stage-side-resize" onPointerDown={dragSide} onDoubleClick={() => { setW(0); put("lvc:sideW", null); }}
        title="Drag to make the call wider or narrower (double-click to reset)" role="separator" aria-orientation="vertical" />}
      {anyCam && !hasScreen && <button className={"chip stage-size" + (small ? " active" : "")} onClick={toggleSmall} aria-pressed={small}
        title={small ? "Make the cameras big again" : "Make the cameras a small row, so the chat gets the room"}><Icon name="cam" size={13} /> Small</button>}
      {hasScreen && (
        <div className={"screens n" + Math.min(visible.length, 4)}>
          {visible.map((sc) => <ScreenView key={sc.id} s={sc} ctl={{ popOut: () => popScreen(sc), hide: () => hide(sc), sound: screenSound(sc) }} />)}
        </div>
      )}
      {mine.length > 0 && <div className="mine-row">
        {mine.map((sc) => <ScreenView key={sc.id} s={sc} ctl={{ popOut: () => {}, hide: () => hide(sc), stop: () => void voice.stopShare(sc.id) }} />)}
      </div>}
      {tucked.length > 0 && (
        <div className="screen-picks">
          {tucked.map((sc) => (
            <button key={sc.id} className="chip" onClick={() => show(sc)} title={popped["s:" + sc.id] ? "Bring it back here" : sc.me ? "Show the preview here" : "Hidden: the picture and its sound aren't sent to you, so it uses none of your data. Click to watch and hear it again"}>
              <Icon name={popped["s:" + sc.id] ? "popout" : "screen"} size={14} />
              {screenLabel(sc)}{popped["s:" + sc.id] ? " · popped out" : ""}
            </button>
          ))}
        </div>
      )}
      <ul className="tiles">
        {voice.people.map((p) => {
          const out = !!p.video && !!popped["c:" + p.id];
          return (
            <li key={p.id} className={"tile" + (p.video && !out ? " with-cam" : "") + (out ? " cam-out" : "") + (p.speaking && !p.muted ? " speaking" : "")} title={p.name}>
              {p.video && !out ? <CamView p={p} onPopOut={() => popCam(p)} />
                : <Avatar name={p.name} size={hasScreen || (anyCam && !grid) ? 36 : grid ? 64 : 56} speaking={p.speaking && !p.muted} />}
              <span className="tile-name">{p.me ? `${p.name} (you)` : p.name}</span>
              {out && <button className="chip" onClick={() => bringBack("c:" + p.id)} title="Bring the camera back here"><Icon name="popout" size={13} /> popped out</button>}
              {p.me
                ? <button className={"tile-badge mine" + (p.muted ? "" : " on")} onClick={() => void voice.toggleMute()}
                    title={p.muted ? "You're muted: click to switch your mic on" : "Your mic is on: click to mute"} aria-label={p.muted ? "Switch your mic on" : "Mute your mic"}>
                    <Icon name={p.muted ? "micOff" : "mic"} size={14} /></button>
                : p.muted && <span className="tile-badge" title="Muted"><Icon name="micOff" size={14} /></span>}
            </li>
          );
        })}
      </ul>
      {sized && !side && <div className="stage-resize" onPointerDown={drag} onDoubleClick={() => { setH(0); put(key, null); }} title="Drag to resize (double-click to reset)" role="separator" aria-orientation="horizontal" />}
      {voice.state !== "connected" && <p className="stage-note">{voice.state === "connecting" ? "Connecting…" : "Reconnecting…"}</p>}
    </section>
  );
}
