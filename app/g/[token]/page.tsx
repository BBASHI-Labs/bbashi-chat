import { redirect } from "next/navigation";
import { viewer } from "@/lib/access";
import { accountById } from "@/lib/accounts";
import { getChannel } from "@/lib/db";
import { passByToken } from "@/lib/guests";
import { GuestForm } from "../../ui/GuestForm";
import { LegalLinks } from "../../ui/LegalLinks";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";

// A guest's invitation: the room's name, who invited them, and the code. Then straight into that one room.
export default async function GuestDoor({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const p = /^[\w-]{8,30}$/.test(token) ? passByToken(token) : null;
  const v = await viewer();
  if (p && v.guest?.id === p.id) redirect("/");   // already in on this device
  const ch = p ? getChannel(p.channel) : undefined;
  const by = p?.by ? accountById(p.by)?.name ?? "" : "";
  return (
    <main className="gate">
      <div className="gate-logo"><span className="logo big" role="img" aria-label={site().name} /></div>
      {!p || !ch || !p.live ? <>
        <h1>This invitation has ended</h1>
        <p className="lead">Ask whoever invited you for a new one.</p>
      </> : <>
        <p className="lead guest-kicker">{site().name}</p>
        <h1>{ch.name}</h1>
        <p className="lead">{by ? `${by} invited you, ${p.name}.` : `You're invited, ${p.name}.`} Type the 6-digit code you were sent.</p>
        <GuestForm token={token} />
        <p className="agree-line">By coming in you agree to the <a href="/terms" target="_blank">terms of use</a> and <a href="/rules" target="_blank">house rules</a>. Calls here may be recorded; you are always told first.</p>
      </>}
      <LegalLinks />
    </main>
  );
}
