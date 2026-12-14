"use client";
// Our own tooltips instead of the browser's: every `title` in the app (now and when React sets a new one) is moved to
// data-tip, so the browser's plain yellow/grey box never shows, and a small styled tip appears on hover (and on
// keyboard focus) after a short wait, below the element or above it when there's no room. Nothing on touch screens.
// Mounted once in the root layout; components keep writing title="…" as usual.
import { useEffect, useRef, useState } from "react";

const WAIT = 450, QUICK = 80;   // first tip; moving on to the next one while a tip is showing

function adopt(el: Element) {
  const t = el.getAttribute("title");
  if (t === null || el.closest("svg")) return;
  el.removeAttribute("title");
  if (!t.trim()) { el.removeAttribute("data-tip"); return; }
  el.setAttribute("data-tip", t);
  // keep a name for screen readers when the title was the only one (icon buttons)
  if (!el.hasAttribute("aria-label") && !el.hasAttribute("aria-labelledby") && !(el.textContent ?? "").trim()) el.setAttribute("aria-label", t);
}

export function Tooltips() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const cur = useRef<Element | null>(null);

  useEffect(() => {
    document.querySelectorAll("[title]").forEach(adopt);
    const mo = new MutationObserver((ms) => {
      for (const m of ms) {
        if (m.type === "attributes") adopt(m.target as Element);
        else m.addedNodes.forEach((n) => { if (n instanceof Element) { if (n.hasAttribute("title")) adopt(n); n.querySelectorAll("[title]").forEach(adopt); } });
      }
      // the tip's element changed its text while showing (e.g. Mute -> Unmute)
      const el = cur.current;
      if (el) { const t = el.getAttribute("data-tip"); if (!t || !el.isConnected) hide(); else setTip((p) => (p && p.text !== t ? { ...p, text: t } : p)); }
    });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["title", "data-tip"] });

    let timer = 0, shownAt = 0;
    const hide = () => { clearTimeout(timer); if (cur.current) shownAt = Date.now(); cur.current = null; setTip(null); };
    const show = (el: Element) => {
      const text = el.getAttribute("data-tip");
      if (!text) return;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      const below = r.bottom + 40 < innerHeight;
      setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below });
    };
    const start = (el: Element) => {
      if (cur.current === el) return;
      clearTimeout(timer);
      cur.current = el;
      setTip(null);
      timer = window.setTimeout(() => { if (cur.current === el) show(el); }, Date.now() - shownAt < 600 ? QUICK : WAIT);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = (e.target as Element | null)?.closest?.("[data-tip]");
      if (el) start(el); else if (cur.current) hide();
    };
    const focus = (e: FocusEvent) => {
      const el = e.target as Element | null;
      if (el?.matches?.(":focus-visible") && el.hasAttribute("data-tip")) start(el);
    };
    const leaveDoc = (e: PointerEvent) => { if (!e.relatedTarget) hide(); };
    document.addEventListener("pointerover", over, true);
    document.addEventListener("focusin", focus, true);
    document.addEventListener("focusout", hide, true);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("keydown", hide, true);
    document.addEventListener("pointerout", leaveDoc, true);
    addEventListener("scroll", hide, true);
    addEventListener("blur", hide);
    return () => {
      mo.disconnect(); clearTimeout(timer);
      document.removeEventListener("pointerover", over, true);
      document.removeEventListener("focusin", focus, true);
      document.removeEventListener("focusout", hide, true);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("keydown", hide, true);
      document.removeEventListener("pointerout", leaveDoc, true);
      removeEventListener("scroll", hide, true);
      removeEventListener("blur", hide);
    };
  }, []);

  // keep it on screen sideways
  useEffect(() => {
    const el = box.current;
    if (!el || !tip) return;
    const w = el.offsetWidth, left = Math.max(8, Math.min(tip.x - w / 2, innerWidth - w - 8));
    el.style.left = `${left}px`;
    el.style.setProperty("--arrow-x", `${tip.x - left}px`);
    el.style.visibility = "visible";
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={box} className={"tip" + (tip.below ? " below" : " above")} role="tooltip"
      style={{ top: tip.below ? tip.y : undefined, bottom: tip.below ? undefined : innerHeight - tip.y, visibility: "hidden" }}>{tip.text}</div>
  );
}
