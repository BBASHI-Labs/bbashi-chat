// On server start: load the site's own look, finish recordings a restart interrupted, put back any missing from their chat, and start the hourly
// clean-up, without waiting for someone to open the chat (the event stream also calls this; it runs once).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  await import("./lib/sitelook").then((m) => m.loadLook()).catch((e) => console.error("the site's look:", e));   // its name is used in emails too
  setTimeout(() => { void import("./lib/recorder").then((m) => m.startSweep()).catch((e) => console.error("recordings at start:", e)); }, 3000);
}
