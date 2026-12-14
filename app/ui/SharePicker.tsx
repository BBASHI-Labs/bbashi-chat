"use client";
// Choosing what to share, in the app (newer versions): a panel by the share button that opened it, with the little pointer,
// instead of the app's picker window in the middle of the screen. Pictures of each game/window or screen, the
// sharpness, and (Windows) the computer's sound. Share tells the app which one, then starts the share as usual.
// In a browser the browser shows its own chooser, so this is never used there.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { desktop, type ShareSource } from "./desktop";
import { Icon } from "./icons";
import { loadShareQuality, saveShareQuality, type ShareQuality } from "./voice";

export const canPickInPage = () => !!desktop()?.shareSources && !!desktop()?.shareChoose;

const W = 420;

/** soundTaken: one of your shares already brings the computer's sound; another would play it twice (and Windows' loopback can't be shared twice). */
export function SharePicker({ anchor, onShare, onClose, soundTaken = false }: { anchor: HTMLElement | null; onShare: (kind: "window" | "screen") => void; onClose: () => void; soundTaken?: boolean }) {
  const [data, setData] = useState<{ canSound: boolean; list: ShareSource[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<"window" | "screen">("window");
  const [picked, setPicked] = useState("");
  const [sound, setSound] = useState(true);
  const [q, setQ] = useState<ShareQuality>("720");
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; nub: number; up: boolean } | null>(null);

  useEffect(() => {
    setQ(loadShareQuality());
    let live = true;
    desktop()?.shareSources?.().then((d) => { if (!live) return; if (!d) { setFailed(true); return; } setData(d); if (!d.list.some((s) => !s.screen)) setTab("screen"); })
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, []);

  // next to the button: above it when it sits low (the call controls), below it when high (the channel's top bar)
  useLayoutEffect(() => {
    const place = () => {
      if (!anchor) return;
      const r = anchor.getBoundingClientRect(), w = Math.min(W, innerWidth - 16), mid = r.left + r.width / 2;
      const left = Math.max(8, Math.min(mid - w / 2, innerWidth - w - 8)), up = r.top > innerHeight / 2;
      setPos(up ? { left, bottom: innerHeight - r.top + 12, nub: mid - left, up } : { left, top: r.bottom + 12, nub: mid - left, up });
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [anchor]);

  const share = (id = picked) => {
    const s = data?.list.find((x) => x.id === id);
    if (!s) return;
    saveShareQuality(q);
    desktop()?.shareChoose?.({ id: s.id, sound: !!data?.canSound && sound && !soundTaken });
    onClose();
    onShare(s.screen ? "screen" : "window");
  };

  useEffect(() => {
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose(); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "Enter" && picked) share(); };
    addEventListener("pointerdown", out); addEventListener("keydown", k);
    return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", k); };
  });

  const list = (data?.list ?? []).filter((s) => s.screen === (tab === "screen"));
  return (
    <div ref={box} className={"share-pick" + (pos?.up ? " up" : " down")} role="dialog" aria-label="Share your screen"
      style={pos ? { left: pos.left, top: pos.top, bottom: pos.bottom, ["--nub-x" as string]: `${pos.nub}px` } : { visibility: "hidden" }}>
      <header><b>Share your screen</b><button className="icon-btn tiny" onClick={onClose} aria-label="Close"><Icon name="x" size={14} /></button></header>
      <div className="seg" role="group" aria-label="What to share">
        <button aria-pressed={tab === "window"} onClick={() => setTab("window")}>Games and windows</button>
        <button aria-pressed={tab === "screen"} onClick={() => setTab("screen")}>Entire screen</button>
      </div>
      <div className="sp-grid">
        {failed ? <p className="hint">Couldn&apos;t list your windows. Close this and try again.</p>
          : !data ? <p className="hint">Looking for your windows…</p>
          : !list.length ? <p className="hint">Nothing to show here.</p>
          : list.map((s) => (
            <button key={s.id} className={"sp-src" + (picked === s.id ? " on" : "")} onClick={() => setPicked(s.id)} onDoubleClick={() => share(s.id)} title={s.name}>
              {s.thumb.length > 40 ? <img className="sp-thumb" src={s.thumb} alt="" /> : <span className="sp-thumb" />}
              <span className="sp-name">{s.icon && <img src={s.icon} alt="" />}<span>{s.name}</span></span>
            </button>
          ))}
      </div>
      <div className="sp-foot">
        <div className="sp-q" role="group" aria-label="Sharpness">
          {(["720", "1080", "1440", "max"] as const).map((x) => (
            <button key={x} aria-pressed={q === x} onClick={() => setQ(x)} title={x === "max" ? "Your screen's full size (uses the most data)" : `${x}p`}>{x === "max" ? "Max" : `${x}p`}</button>
          ))}
        </div>
        <button className="btn primary" disabled={!picked} onClick={() => share()}>Share</button>
      </div>
      {data?.canSound && !soundTaken && (
        <label className="sp-sound"><button type="button" role="switch" aria-checked={sound} className="switch" onClick={() => setSound(!sound)}><i /></button>
          Share sound <small>your friends hear your computer too</small></label>
      )}
    </div>
  );
}
