import type { Metadata } from "next";
import { houseRules } from "@/lib/pages";
import { site } from "@/lib/site";
import { LegalLinks } from "../ui/LegalLinks";

export const generateMetadata = (): Metadata => ({ title: `House rules · ${site().name}`, description: `What's OK in ${site().name}, and what isn't.` });

// Public (no password). The rules: lib/pages.ts, as in /api/rules.
export default async function Rules() {
  const { name, contact } = site();
  return (
    <main className="privacy-page">
      <a href="/" aria-label={site().name}><span className="logo big" role="img" aria-label={site().name} /></a>
      <h1>House rules</h1>
      <p>{name} is for friends hanging out. These apply everywhere, in public and private channels; they&apos;re part of the <a href="/terms">terms of use</a>.</p>
      <ol className="rules-list">{(await houseRules()).map((r) => <li key={r}>{r}</li>)}</ol>
      <p>See something that breaks them? Report the message with its flag (or a long press){contact && <>, or write to <a href={`mailto:${contact}`}>{contact}</a></>}.</p>
      <LegalLinks />
    </main>
  );
}
