"use client";
// The version by the app's name: a click shows what's new. A small dot while there's news you haven't seen.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CHANGES } from "./changes";
import { Icon } from "./icons";

const seenKey = "lvc:seenVersion";
export function WhatsNew({ version }: { version: string }) {
  const v = version.split(" ")[0];
  const [open, setOpen] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // the little pointer at the top of the panel, under the version button
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const el = pop.current, b = box.current?.querySelector(".version");
      if (!el || !b) return;
      const r = b.getBoundingClientRect(), p = el.getBoundingClientRect();
      const x = r.left + r.width / 2 - p.left;
      el.classList.toggle("nubbed", x > 16 && x < p.width - 16);
      el.style.setProperty("--nub-x", `${x}px`);
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [open]);
  useEffect(() => { try { setUnseen(!!CHANGES.length && localStorage.getItem(seenKey) !== CHANGES[0].v && v !== "dev"); } catch {} }, [v]);
  useEffect(() => {
    if (!open) return;
    try { localStorage.setItem(seenKey, CHANGES[0]?.v ?? ""); } catch {}
    setUnseen(false);
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("pointerdown", out); addEventListener("keydown", esc);
    return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="whatsnew" ref={box}>
      <button className="version" onClick={() => setOpen((o) => !o)} title={`Version ${version}: what's new`} aria-expanded={open}>
        {v}{unseen && <span className="new-dot" aria-label="New" />}
      </button>
      {open && (
        <div className="whatsnew-pop" ref={pop} role="dialog" aria-label="What's new">
          <header><b>What&apos;s new</b><button className="icon-btn tiny" onClick={() => setOpen(false)} aria-label="Close"><Icon name="x" size={14} /></button></header>
          <div className="whatsnew-list">
            {CHANGES.map((c) => (
              <section key={c.v} className={c.v === v ? "current" : undefined}>
                <h4>{c.v}{c.v === v && <span className="tag">yours</span>}<small>{c.date}</small></h4>
                <ul>{c.items.map((x) => <li key={x}>{x}</li>)}</ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
