# How it's built

For people who want to read the code, change it, or know what's running on their server.

## The parts

| Part | What it does | Open to the internet |
|---|---|---|
| `proxy` | Caddy. Gets the https certificate and passes everything on | 80 and 443 TCP |
| `app` | The chat: Next.js and React, with an SQLite database | no |
| `livekit` | LiveKit. Voices, cameras and screens | 7881 TCP and 7882 UDP |
| `emoji` | Makes the animated emoji once, then rests | no |

They run in Docker, described in `compose.yml`. Everything the chat keeps is in one volume called `data`: the database, the files and the recordings.

New messages reach open pages over one long-lived connection (server-sent events). Calls go from the browser straight to LiveKit, with a pass the app makes for each person and channel.

## Run it on your computer

You need Node.js 24 and Docker.

    git clone https://github.com/BBASHI-Labs/bbashi-chat.git
    cd bbashi-chat
    npm install
    npm run livekit    # the voice server, in its own window
    npm run dev        # http://127.0.0.1:3100

There is no password set then, so come in with an invite link:

    npm run invite

## Where things are

| Folder | What's in it |
|---|---|
| `app/ui/` | what you see. `App.tsx` is the one screen, `voice.ts` the call, `Stage.tsx` the screens and cameras |
| `app/api/` | what the page asks the server |
| `lib/` | the server's own work: database, accounts, who may do what, recordings |
| `desktop/` | the app for Windows, Mac and Linux (Electron) |
| `selfhost/` | settings for the proxy and the voice server |
| `content/` | the general privacy page, terms and house rules |
| `docs/` | these pages |

Who may see or change a channel is decided in one place, `lib/access.ts`. If you add something that concerns a channel, use `requireChannel()` from there.

A few more rules keep it safe:

- Who may be in a call is checked again every time someone joins (`lib/callguard.ts`), by the id in their identity, never by name.
- Anything people could guess or send too often goes through `lib/limit.ts`. Read the request first, then count.
- `proxy.ts` refuses changes sent by other websites.
- Channel and account numbers are never used twice (`nextId()` in `lib/db.ts`).

## Send us a change

Found a bug or have an idea? [Tell us first](https://github.com/BBASHI-Labs/bbashi-chat/issues/new/choose), so you don't build something we can't take. Keep a change small, say what it does for the people using it, and make sure `npm run build` passes.

We like it light. A new feature has to earn its place.

## Your own version

The licence is [AGPL-3.0](https://github.com/BBASHI-Labs/bbashi-chat/blob/main/LICENSE). Use it, change it and share it, also at work. If others use your changed version, even only over the internet, you must offer them its code under the same licence.

Please give your version its own name. The Credits page says what it's made from, and has to stay.
