import type { Metadata } from "next";
import credits from "../../credits.json";
import { LegalLinks } from "../ui/LegalLinks";
import { PROJECT, site } from "@/lib/site";

export const generateMetadata = (): Metadata => ({ title: `Credits · ${site().name}`, description: `The people and projects ${PROJECT.name} is built with.` });

// Public (no password). The list is credits.json; the full texts are public/licenses.txt (npm run credits makes it).
export default function Credits() {
  return (
    <main className="privacy-page">
      <a href="/" aria-label={site().name}><span className="logo big" role="img" aria-label={site().name} /></a>
      <h1>Credits</h1>
      <p className="made-by">{site().name !== PROJECT.name && <>{site().name} runs on {PROJECT.name}. </>}{PROJECT.name} is made by <b>{PROJECT.maker}</b>.</p>
      <p>It is built with the work of many others, who share it for free. Thank you.</p>
      {credits.map((g) => <section key={g.title}>
        <h2>{g.title}</h2>
        <ul>{g.items.map((i) => <li key={i.name}><a href={i.url} target="_blank" rel="noreferrer">{i.name}</a>: {i.what}. <small>By {i.by}, {i.license}</small></li>)}</ul>
      </section>)}
      <p><a href="/licenses.txt" target="_blank" rel="noreferrer">All licences in full</a></p>
      <p>{PROJECT.name} is free. If you like it, you can <a href={PROJECT.support} target="_blank" rel="noreferrer">leave a tip on Ko-fi</a>.</p>
      <LegalLinks />
    </main>
  );
}
