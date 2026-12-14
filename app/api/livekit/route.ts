import { WebhookReceiver } from "livekit-server-sdk";
import { refreshPresence } from "@/lib/events";
import { smallText } from "@/lib/limit";

// LiveKit tells us the moment someone joins, leaves or starts/stops sharing (webhooks, signed with the
// "webhook" key: LIVEKIT_WEBHOOK_SECRET), instead of us asking every few seconds. We then read who is
// where once and send it to the open pages. Mutes come from the pages themselves (PATCH /api/voice).
const receiver = () => new WebhookReceiver("webhook", process.env.LIVEKIT_WEBHOOK_SECRET ?? "devwebhook");
const MATTERS = new Set(["participant_joined", "participant_left", "track_published", "track_unpublished", "room_finished"]);

export async function POST(req: Request) {
  let event;
  try { event = await receiver().receive((await smallText(req, 512 * 1024)) ?? "", req.headers.get("authorization") ?? undefined); }
  catch { return new Response("Not from our LiveKit.", { status: 401 }); }
  if (MATTERS.has(event.event)) void refreshPresence();
  return new Response(null, { status: 204 });
}
