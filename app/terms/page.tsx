import type { Metadata } from "next";
import { legalHtml } from "@/lib/pages";
import { site } from "@/lib/site";
import { LegalLinks } from "../ui/LegalLinks";

export const generateMetadata = (): Metadata => ({ title: `Terms of use · ${site().name}`, description: `The terms for using ${site().name}, in plain words.` });

// Public (no password), like the privacy page. The text: lib/pages.ts. A change people should agree to again:
// raise TERMS_VERSION in lib/terms.ts.
export default async function Page() {
  return (
    <main className="privacy-page">
      <a href="/" aria-label={site().name}><span className="logo big" role="img" aria-label={site().name} /></a>
      <div dangerouslySetInnerHTML={{ __html: await legalHtml("terms") }} />
      <LegalLinks />
    </main>
  );
}
