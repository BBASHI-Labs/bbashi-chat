"use client";
// Our own drop-down (never the browser's): a button showing the choice, and a list that opens under it
// (or above it, near the bottom of the screen). Keyboard: Enter/Space/↓ opens, ↑↓ move, Enter picks, Esc closes.
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./icons";

export type Option = { value: string; label: string };

export function Select({ value, options, onChange, label }: { value: string; options: Option[]; onChange: (v: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [up, setUp] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const r = box.current?.getBoundingClientRect();
    setUp(!!r && innerHeight - r.bottom < Math.min(260, options.length * 36 + 16) && r.top > innerHeight - r.bottom);
    setHi(Math.max(0, options.findIndex((o) => o.value === value)));
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("pointerdown", out);
    return () => removeEventListener("pointerdown", out);
  }, [open, options, value]);
  useEffect(() => { if (open) list.current?.children[hi]?.scrollIntoView({ block: "nearest" }); }, [hi, open]);

  const pick = (v: string) => { setOpen(false); if (v !== value) onChange(v); };
  const key = (e: React.KeyboardEvent) => {
    if (!open) { if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); setOpen(true); } return; }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(options.length - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(options[hi]?.value ?? value); }
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div className={"select" + (open ? " open" : "") + (up ? " up" : "")} ref={box}>
      <button type="button" className="select-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={label} aria-controls={id}
        onClick={() => setOpen((o) => !o)} onKeyDown={key}>
        <span>{current?.label ?? ""}</span><Icon name="down" size={16} />
      </button>
      {open && (
        <ul className="select-list" role="listbox" id={id} ref={list} aria-label={label}>
          {options.map((o, i) => (
            <li key={o.value} role="option" aria-selected={o.value === value} className={i === hi ? "hi" : undefined}
              onPointerEnter={() => setHi(i)} onClick={() => pick(o.value)}>
              <span className="tick">{o.value === value && <Icon name="check" size={14} />}</span>{o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
