<a href="https://bbashi.chat"><img src="docs/pictures/banner.webp" alt="BBASHI Chat: your own chat app. Talk, share your screens and write, with your friends or your team, on your own server. Free and open source."></a>

# BBASHI Chat

A chat app for your friends and your team: voice, shared screens and chat, on your own server. Free, with no ads, no tracking and no company in between.

**[Website](https://bbashi.chat)** · **[Run your own](docs/install.md)** · **[Guides](docs/README.md)** · **[Windows, Mac and Linux apps](docs/apps.md)**

<img src="docs/pictures/film.webp" alt="A silent film of the app: writing, joining a call, two friends sharing their screens, recording a call, and giving the chat its own logo and colour">

*The app itself, in 43 seconds.*

## What it does

- **Talk**: noise removal, push to talk (inside games too, with the app), and a volume for each person
- **Share screens**: up to your screen's full size, several at once, also from one person, with sound, popped out or full screen
- **Cameras**, big, small or in their own window
- **Chat**: files up to 200 MB or any limit you set, replies, reactions, mentions, animated emoji, your own emoji and stickers
- **Private rooms**, and guests for just one of them: a link and a code, no account
- **Call recordings** in private rooms, with a written version if you connect [Scriberr](docs/settings.md#transcripts-of-recordings)
- **Accounts if you want them**: password, passkey, email link, Discord, Google, Microsoft or Apple
- **Your own look**: name, logo, colour and welcome words
- Runs in the browser, on computers and phones

<p><img src="docs/pictures/phone.webp" width="22%" alt="The same chat on a phone"> &nbsp; <img src="docs/pictures/own-look.webp" width="74%" alt="Settings, This chat: giving a chat its own logo, colour and welcome words"></p>

## A few facts

- **It's small.** The whole thing, voice server and database included, sits at about 200 MB of memory while it waits for you.
- **It opens fast.** The sign-in page is about 250 KB, everything included. That's less than one phone photo.
- **You can read it.** About 11,000 lines of our own code, and ten packages it directly depends on.
- **It moves house.** One command saves the whole chat and its settings as two files. Another puts them back, also on a new server.
- **Noise goes before your voice does.** Noise removal runs on your own device, before anything is sent.
- **Nobody is just a letter.** No photo? You get an animal. Or put together a face of your own.

<img src="docs/pictures/people.webp" width="760" alt="Ten drawn pictures: a fox, a panda, a frog, an owl, a lion, a penguin, three faces, and one with initials">

*Memory and page size measured on our own server in December 2026.*

## Run your own

You need a small Linux server with [Docker](https://docs.docker.com/engine/install/) and a web address pointing to it. Then:

    git clone https://github.com/BBASHI-Labs/bbashi-chat.git
    cd bbashi-chat
    ./setup.sh

It asks five questions and starts your chat, with https. **[The full guide](docs/install.md)** goes through every step, and covers updates, backups and what to do when something doesn't work.

```mermaid
flowchart LR
  you([You and your friends]) -- pages and messages --> proxy[Proxy<br>https]
  you -- voices and screens --> voice[Voice server<br>LiveKit]
  subgraph your server
    proxy --> chat[The chat<br>Next.js]
    proxy --> voice
    chat --> data[(Everything it keeps<br>SQLite and files)]
    chat <--> voice
  end
```

## Good to know

- It's made for groups that know each other, such as friends or a [small company](docs/work.md), not for thousands of people. There is one server, and one site owner.
- Whoever runs a server is responsible for it: who gets in, what is kept, and the privacy page and terms. General ones are included as a starting point. They are not legal advice.
- The site owner can look into any channel, private ones too. Members see when they do.
- Calls are encrypted on their way to and from your server, but not end to end: whoever runs the server could technically listen in. [Who can see what](docs/privacy.md)

## What's been tested, and reporting bugs

We use BBASHI Chat ourselves, on our own server, with friends in different countries. The install above was tested on a fresh Debian 13 server: installing, calls, recordings, updating, backups and restoring.

Not tried yet: that install with a public web address (so the automatic https certificate and calls over the internet), other Linux versions, and ARM computers such as a Raspberry Pi. **Want to be the first?** Try it and [tell us how it went](https://github.com/BBASHI-Labs/bbashi-chat/issues/new?template=tried.yml).

Found a bug? [Report it](https://github.com/BBASHI-Labs/bbashi-chat/issues/new/choose) and we'll look into it. Found a security problem? Please report it [privately](SECURITY.md).

## Change it

Next.js, React, SQLite and LiveKit. You need Node.js 24 and Docker.

    npm install
    npm run livekit    # the voice server, for trying things out
    npm run dev        # http://127.0.0.1:3100
    npm run invite     # the link that lets you in

[How it's built](docs/develop.md) shows where everything is.

## Support

BBASHI Chat is made by BBASHI Labs in Switzerland and stays free. If you like it, you can [leave a tip on Ko-fi](https://ko-fi.com/bbashilabs).

## Licence

[AGPL-3.0](LICENSE): use it, change it and share it. If you change it and let others use your version, you must share your changes with them too. It's built with the work of many others: [credits](CREDITS.md).
