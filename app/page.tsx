import { cookies } from "next/headers";
import { channelsFor, isSiteOwner, password, viewer } from "@/lib/access";
import { PENDING_COOKIE, take } from "@/lib/auth";
import { App } from "./ui/App";
import { NameForm } from "./ui/NameForm";
import { FinishForm, Who } from "./ui/AccountForms";
import { AgreeLine, LegalLinks } from "./ui/LegalLinks";
import { termsAgreed } from "@/lib/accounts";
import { TERMS_VERSION } from "@/lib/terms";
import { WELCOME, site } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ bad?: string; signin_error?: string }> }) {
  const v = await viewer();
  if (v.ok && v.name) return <App me={v.name} guest={v.guest ? v.guest.channel : null} account={v.account ? { id: v.account.id, name: v.account.name } : null}
    initialChannels={await channelsFor()} siteOwner={isSiteOwner(v.account)} version={process.env.APP_VERSION || "dev"}
    termsOk={v.account ? termsAgreed(v.account.id) >= TERMS_VERSION : null} />;
  if (v.blocked) return (
    <main className="gate">
      <div className="gate-logo"><span className="logo big" role="img" aria-label={site().name} /></div>
      <h1>You can&apos;t come in</h1>
      <p className="lead">The site owner blocked this account. If you think that&apos;s a mistake, ask them.</p>
      <LegalLinks />
    </main>
  );
  if (v.guestGone) return (   // a guest whose pass ended: no password box, just what happened
    <main className="gate">
      <div className="gate-logo"><span className="logo big" role="img" aria-label={site().name} /></div>
      <h1>Your invitation has ended</h1>
      <p className="lead">It ran out or was taken back. Ask whoever invited you for a new one.</p>
      <LegalLinks />
    </main>
  );
  const { bad, signin_error: error = "" } = await searchParams;
  const finishing = v.ok && !!take((await cookies()).get(PENDING_COOKIE)?.value, true);
  return (
    <main className="gate">
      <div className="gate-logo"><span className="logo big" role="img" aria-label={site().name} /></div>
      <h1>{site().name}</h1>
      {finishing ? <FinishForm />
        : v.ok ? <Who taken={v.taken} error={error} />
        : password() ? <><p className="lead">{bad ? "That invite link doesn't work anymore. Use the password instead." : site().welcome || WELCOME}</p><NameForm withPassword />{error && <p className="error" role="alert">{error}</p>}</>
        : <p className="lead">{bad ? "That invite link doesn't work anymore. Ask for the new one." : site().welcome || "A private hangout. Open the invite link you were sent to get in."}</p>}
      {(finishing || v.ok || password()) && <AgreeLine />}
      <LegalLinks />
    </main>
  );
}
