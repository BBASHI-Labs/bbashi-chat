import type { Metadata } from "next";
import { legalHtml } from "@/lib/pages";
import { site } from "@/lib/site";
import { LegalLinks } from "../ui/LegalLinks";

export const generateMetadata = (): Metadata => ({ title: `Privacy · ${site().name}`, description: `What ${site().name} keeps, what it doesn't, and where.` });

// Public (no password): linked from the sign-in screens, and what Google asks for to show our name and logo
// on its sign-in screen. The text: lib/pages.ts.
export default async function Page() {
  return (
    <main className="privacy-page">
      <a href="/" aria-label={site().name}><span className="logo big" role="img" aria-label={site().name} /></a>
      <div dangerouslySetInnerHTML={{ __html: await legalHtml("privacy") }} />
      <LegalLinks />
    </main>
  );
}
