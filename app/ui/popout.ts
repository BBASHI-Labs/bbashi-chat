"use client";
// Pop a shared screen (or a friend's camera) out into its own window: resizable, movable to another monitor, several at once,
// and it keeps playing while this tab is in the background (e.g. while you're in the game).
// On phones (no real windows) it uses the system's picture-in-picture instead.
import type { Track } from "livekit-client";

// LiveKit's adaptive stream only sends video someone can see. A window it doesn't know about would look
// "hidden", so we tell it about the pop-out: always visible (like picture-in-picture), at the window's size.
type Info = { element: object; width(): number; height(): number; visible: boolean; pictureInPicture: boolean;
  visibilityChangedAt: number | undefined; handleResize?: () => void; handleVisibilityChanged?: () => void; observe(): void; stopObserving(): void };
type Observable = Track & { observeElementInfo?: (i: Info) => void; stopObservingElementInfo?: (i: Info) => void };

export type PopOut = { win: Window; setTrack(t: Track): void; ended(): void; close(): void };

export function canPopOutWindow() {
  return typeof window !== "undefined" && !matchMedia("(hover: none)").matches;
}

/** `id` names the window (one per screen or camera); `endText` is what it says when the picture stops. */
export function popOut(id: string, title: string, track: Track, onClosed: () => void, opts: { endText?: string; width?: number; height?: number } = {}): PopOut | null {
  const w = window.open("", `lvc-${id}`, `popup,width=${opts.width ?? 1024},height=${opts.height ?? 600}`);
  if (!w) return null;
  const d = w.document;
  d.head.innerHTML = `<meta name="viewport" content="width=device-width,initial-scale=1"><style>
    html,body{margin:0;height:100%;background:#000;overflow:hidden;font:14px system-ui,sans-serif}
    video{width:100%;height:100%;object-fit:contain;display:block}
    p{position:fixed;left:10px;bottom:10px;margin:0;color:#fff;background:rgb(0 0 0/.55);padding:3px 9px;border-radius:6px;transition:opacity .4s}
    body:not(:hover) p{opacity:0}
    .end{position:fixed;inset:0;display:grid;place-items:center;color:#aaa;font-size:16px}
  </style>`;
  d.title = title;
  d.body.innerHTML = "";
  const v = d.createElement("video");
  v.autoplay = true; v.playsInline = true; v.muted = true;
  v.title = "Double-click for full screen";
  v.addEventListener("dblclick", () => { if (d.fullscreenElement) void d.exitFullscreen(); else void v.requestFullscreen?.().catch(() => {}); });
  const cap = d.createElement("p"); cap.textContent = title;
  d.body.append(v, cap);

  let cur: Observable = track;
  const info: Info = {
    element: v, visible: true, pictureInPicture: true, visibilityChangedAt: Date.now(),
    width: () => w.innerWidth, height: () => w.innerHeight,
    observe() { w.addEventListener("resize", onResize); }, stopObserving() { w.removeEventListener("resize", onResize); },
  };
  function onResize() { info.handleResize?.(); }
  const use = (t: Observable) => {
    cur.stopObservingElementInfo?.(info);
    cur = t;
    v.srcObject = new MediaStream([t.mediaStreamTrack]);
    void v.play().catch(() => {});
    t.observeElementInfo?.(info);
  };
  use(track);

  let closed = false;
  const done = () => { if (closed) return; closed = true; cur.stopObservingElementInfo?.(info); onClosed(); };
  w.addEventListener("pagehide", done);
  // A closed window doesn't always say so; check now and then.
  const poll = setInterval(() => { if (w.closed) { clearInterval(poll); done(); } }, 1000);
  w.focus();
  return {
    win: w,
    setTrack: (t) => { if (t !== cur) use(t); },
    ended: () => {
      v.srcObject = null; cap.remove();
      const end = d.createElement("div"); end.className = "end"; end.textContent = opts.endText ?? "They stopped sharing.";
      d.body.append(end);
      setTimeout(() => w.close(), 2500);
    },
    close: () => { clearInterval(poll); done(); w.close(); },
  };
}

/** Phones: float the video in the system's picture-in-picture window. */
export async function floatVideo(v: HTMLVideoElement | null) {
  if (!v) return;
  const x = v as HTMLVideoElement & { webkitSetPresentationMode?: (m: string) => void };
  if (document.pictureInPictureEnabled && v.requestPictureInPicture) await v.requestPictureInPicture().catch(() => {});
  else x.webkitSetPresentationMode?.("picture-in-picture");
}
