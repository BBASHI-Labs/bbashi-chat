# BBASHI Chat

Voice, screen sharing and chat for you and your friends, on your own server. Free, with no ads, no tracking and no company in between.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/call-dark.webp">
  <img src="docs/pictures/call.webp" alt="A call in BBASHI Chat: the chat on the left, a friend's shared screen on the right">
</picture>

**[Watch it in use](https://bbashi.chat)**

- **Talk**: voice channels with noise removal, push to talk, and a volume for each person
- **Share screens**: up to your screen's full size, several at once (also from one person), with sound, popped out or full screen
- **Cameras**
- **Chat**: files, replies, reactions, mentions, animated emoji, your own emoji and stickers
- **Private rooms**, with guest invitations for people who don't have an account
- **Call recordings** in private rooms: the sound is saved in the chat
- **Accounts if you want them**: password, passkey, email link, Discord, Google, Microsoft or Apple
- **Your own look**: name, logo, colour and welcome words
- Runs in the browser on computers and phones

<p><img src="docs/pictures/phone.webp" width="240" alt="The same chat on a phone"> &nbsp; <img src="docs/pictures/own-look.webp" width="600" alt="Settings, This chat: giving a chat its own logo, colour and welcome words"></p>

## Run your own

You need a small Linux server with [Docker](https://docs.docker.com/engine/install/) and a web address pointing to it. Then:

    git clone https://github.com/BBASHI-Labs/bbashi-chat.git
    cd bbashi-chat
    ./setup.sh

It asks five questions and starts your chat, with https. **[The full guide](docs/install.md)** goes through every step, and covers updates, backups and what to do when something doesn't work. All settings: [docs/settings.md](docs/settings.md).

## Good to know

- It's made for groups of friends, not for thousands of people. There is one server, and one site owner.
- Whoever runs a server is responsible for it: who gets in, what is kept, and the privacy page and terms. General ones are included as a starting point. They are not legal advice.
- The site owner can look into any channel, private ones too. Members see when they do.
- Calls are encrypted on their way to and from your server, but not end to end: whoever runs the server could technically listen in.

## What's been tested, and reporting bugs

We use BBASHI Chat ourselves, on our own server, with friends in different countries. The install above was tested on a fresh Debian 13 server: installing, calls, recordings, updating, backups and restoring.

Not tried yet: that install with a public web address (so the automatic https certificate and calls over the internet), other Linux versions, and ARM computers such as a Raspberry Pi. If you run it on one, tell us how it went.

Found a bug? [Report it](https://github.com/BBASHI-Labs/bbashi-chat/issues/new/choose) and we'll look into it. Found a security problem? Please report it [privately](SECURITY.md).

## Change it

Next.js, React, SQLite and LiveKit. You need Node.js 24 and Docker.

    npm install
    npm run livekit    # the voice server, for trying things out
    npm run dev        # http://127.0.0.1:3100

## Support

BBASHI Chat is made by BBASHI Labs in Switzerland and stays free. Its website is [bbashi.chat](https://bbashi.chat). If you like it, you can [leave a tip on Ko-fi](https://ko-fi.com/bbashilabs).

## Licence

[AGPL-3.0](LICENSE): use it, change it and share it. If you change it and let others use your version, you must share your changes with them too. It's built with the work of many others: [credits](CREDITS.md).
