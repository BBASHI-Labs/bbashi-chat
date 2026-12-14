import { password, viewer } from "@/lib/access";
import { NameForm } from "../../ui/NameForm";
import { EmailLink } from "./EmailLink";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";

// Where email links land: one button, so a mail scanner opening the link doesn't use it up.
// On a device that hasn't had the site password yet, it asks for that first (then the button).
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const t = (await searchParams).t ?? "";
  const ok = (await viewer()).ok;
  return (
    <main className="gate">
      <div className="gate-logo"><span className="logo big" role="img" aria-label={site().name} /></div>
      <h1>{site().name}</h1>
      {ok ? <EmailLink t={t} />
        : password() ? <><p className="lead">First the {site().name} password, then you&apos;re signed in.</p><NameForm withPassword /></>
        : <p className="lead">Open your invite link first, then this link again.</p>}
    </main>
  );
}
