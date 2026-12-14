import { site } from "@/lib/site";

// The small line of links on the public pages and the way in: privacy, terms, house rules, the website of whoever runs this.
export function LegalLinks() {
  const { homepage } = site();
  return (
    <p className="gate-foot">
      <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/rules">House rules</a> · <a href="/credits">Credits</a>{homepage && <> · <a href={homepage} target="_blank" rel="noreferrer">{new URL(homepage).hostname}</a></>}
    </p>
  );
}

/** Under the way in (and making an account): coming in means agreeing. */
export function AgreeLine() {
  return <p className="agree-line">By coming in you agree to the <a href="/terms" target="_blank">terms of use</a> and <a href="/rules" target="_blank">house rules</a>, and you&apos;re 16 or older (or have a parent&apos;s OK).</p>;
}
