// Who may be in a channel's call. A ticket (lib/livekit.ts) is only looked at when someone connects, and an old or
// renewed one still opens the door after they were removed. So everyone in a call is checked again each time someone
// joins and every 30 seconds (refreshPresence in lib/events.ts); whoever may no longer be there is taken out.
// Goes by the id in the identity, which only this server hands out, never by the name.
import { isIn } from "./access";
import { accountById, isBlockedId } from "./accounts";
import { getChannel } from "./db";
import { getPass, passLive } from "./guests";

export function mayBeInCall(channel: number, identity: string): boolean {
  if (identity.startsWith("rec:")) return true;   // our own recorder
  const ch = getChannel(channel), m = /^([agn])([^#]*)#/.exec(identity);
  if (!ch || !ch.allow.voice || !m) return false;
  if (m[1] === "n") return ch.kind === "public";   // a typed name, no account
  const id = Number(m[2]);
  if (m[1] === "g") return passLive(id) && isIn(ch, { name: "", account: null, guest: { id, channel: getPass(id)!.channel } });
  const account = accountById(id);
  return !!account && !isBlockedId(id) && isIn(ch, { name: account.name, account, guest: null });
}
