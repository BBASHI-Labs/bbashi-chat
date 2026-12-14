"use client";
// Terms, house rules and privacy read in place: a click on a link to one of them (Settings → About, the terms bar,
// the agree line on the way in) opens it over the app, which is blurred behind it, instead of a new window.
// The whole layer scrolls like a page; ✕, Esc or a click beside the text closes it. On the pages themselves links work as usual.
import { useEffect, useRef, useState } from "react";

const PAGES = ["/terms", "/rules", "/privacy", "/credits"];

// Cloudflare hides email addresses in the pages it serves ("[email protected]", decoded by its own script, which
// doesn't run in here): the hex is a key byte followed by the address XOR-ed with it. Put the addresses back.
function cfDecode(hex: string): string {
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  return out;
}
function unhideEmails(root: Element) {
  root.querySelectorAll("[data-cfemail]").forEach((el) => { el.replaceWith(cfDecode(el.getAttribute("data-cfemail") || "")); });
  root.querySelectorAll('a[href*="/cdn-cgi/l/email-protection#"]').forEach((a) => {
    a.setAttribute("href", "mailto:" + cfDecode(a.getAttribute("href")!.split("#")[1] || ""));
  });
}

export function LegalReader() {
  const [html, setHtml] = useState<string | null>(null);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (PAGES.includes(location.pathname)) return;
    const open = async (path: string) => {
      try {
        const doc = new DOMParser().parseFromString(await (await fetch(path)).text(), "text/html");
        const main = doc.querySelector("main.privacy-page");
        if (!main) { window.open(path, "_blank"); return; }
        main.querySelector('a[href="/"]')?.remove();
        unhideEmails(main);   // the logo link would load the app in here
        setHtml(main.innerHTML);
        layer.current?.scrollTo(0, 0);
      } catch { window.open(path, "_blank"); }
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      const href = a?.getAttribute("href");
      if (!href || !PAGES.includes(href)) return;
      e.preventDefault();
      void open(href);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (html === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setHtml(null); } };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [html]);

  if (html === null) return null;
  return (
    <div className="legal-reader" ref={layer} role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setHtml(null); }}>
      <button className="legal-close" aria-label="Close" onClick={() => setHtml(null)}>✕</button>
      <main className="privacy-page" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
