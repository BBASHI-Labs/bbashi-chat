"use client";
// The little ⓘ: an explanation one hover or tap away instead of a paragraph on screen.
// Hover (mouse) or tap/click (touch) opens it; a tap elsewhere or Esc closes it.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

export function Info({ children, label = "More about this", side = "auto", icon = "info" }: { children: ReactNode; label?: string; side?: "auto" | "left" | "right"; icon?: "info" | "help" }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  // floats over everything (panels scroll and would cut it off): below the ⓘ, or above it near the bottom
  useEffect(() => {
    if (!open || !box.current) return;
    const r = box.current.getBoundingClientRect(), w = 240;
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
    setPos(innerHeight - r.bottom < 160 ? { left, bottom: innerHeight - r.top + 6 } : { left, top: r.bottom + 6 });
  }, [open]);
  const box = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    addEventListener("pointerdown", out); addEventListener("keydown", esc, true);
    return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", esc, true); };
  }, [open]);
  return (
    <span ref={box} className={"info" + (open ? " open" : "") + (side !== "auto" ? " " + side : "")}
      onMouseEnter={(e) => { if (matchMedia("(hover: hover)").matches) { setOpen(true); e.currentTarget.dataset.hover = "1"; } }}
      onMouseLeave={(e) => { if (e.currentTarget.dataset.hover) { setOpen(false); delete e.currentTarget.dataset.hover; } }}>
      <button type="button" className="info-btn" aria-label={label} aria-expanded={open} aria-describedby={open ? id : undefined}
        onClick={(e) => {
          e.preventDefault(); e.stopPropagation();
          const wrap = e.currentTarget.parentElement!;
          if (wrap.dataset.hover) { delete wrap.dataset.hover; setOpen(true); }   // opened by hovering: a click pins it open
          else setOpen((o) => !o);
        }}><Icon name={icon} size={15} /></button>
      {open && pos && <span className="info-pop" role="tooltip" id={id} style={pos}>{children}</span>}
    </span>
  );
}
