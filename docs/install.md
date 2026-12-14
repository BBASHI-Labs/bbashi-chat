# Run BBASHI Chat on your own server

It takes about half an hour the first time. You should be comfortable typing a few commands on a Linux server. No programming needed.

## 1. What you need

**A server.** Any Linux computer that's always on, with 2 GB of memory and 10 GB of free disk space.
- *Rented* (easiest): the smallest virtual server with 2 GB from any provider will do for a group of friends. Screen sharing uses a lot of traffic, so check how much is included.
- *At home*: works too, but your router must let people in (step 3), and your upload speed decides how many can watch a screen. A sharp screen uses about 3 Mbit/s for each person watching, and up to 6 at the highest setting.

**A web address**, like `chat.example.com`. Browsers only allow a microphone on secure (https) pages, and that needs a name; an IP address alone isn't enough. You can buy one, or get a free one from a service like [DuckDNS](https://www.duckdns.org).

**Docker** on the server: [how to install it](https://docs.docker.com/engine/install/). Check with `docker compose version`. You also need `git` (`git --version`; on Debian and Ubuntu: `sudo apt install git`).

On a fresh server, Docker only works with `sudo`. Then put `sudo` in front of every `./setup.sh`, `./backup.sh` and `docker compose` in this guide.

## 2. Point the address to your server

Where you manage your web address, add an **A record**: the name (`chat`) and your server's public IPv4 address. Don't add an AAAA record unless your server has working IPv6.

If you use Cloudflare, set the record to **DNS only** (grey cloud).

Check from your own computer that it answers with your server's address. It can take a few minutes:

    nslookup chat.example.com

## 3. Open the doors

These must be reachable from the internet:

| Port | What for |
|---|---|
| 80 TCP | getting the https certificate |
| 443 TCP | the chat's pages |
| 7882 UDP | voice and screens |
| 7881 TCP | voice and screens, where a network blocks UDP |

- *Rented server*: allow them in the provider's firewall, if it has one.
- *At home*: in your router, forward all four to the server.

Keep everything else closed. The chat's inner parts are not reachable from outside.

## 4. Install

On the server:

    git clone https://github.com/BBASHI-Labs/bbashi-chat.git
    cd bbashi-chat
    ./setup.sh

It asks for:
1. **The web address** from step 2.
2. **What your chat is called.**
3. **Who runs it**, shown on the privacy page. You can leave it empty.
4. **An email address** for questions and reports. You can leave it empty.
5. **The password your friends type to get in.** Press Enter to get a random one, or choose your own with at least 8 characters. Don't use a name people could guess, like the chat's or your own.

The first start takes a few minutes. At the end it shows your address and the password.

## 5. Make your account first

Open your address, type the password and **create your own account before you invite anyone**. The first account becomes the site owner, who handles reports and can look into every channel.

Then join voice with a friend who is *not* on your network, and share a screen. If that works, everything does.

## 6. Make it yours

Open **Settings > This chat** (only you see it, as the site owner): give your chat its own name, logo, colour and welcome words. Everyone sees them straight away. The Credits page keeps saying what it runs on and who made it.

## 7. Invite your friends

Send them the address and the password, or use **Invite a friend** in the chat for a link that needs no password.

On a phone, "Add to Home Screen" makes it look like an app.

## Before others use it

Read the privacy page and the terms at the bottom of your sign-in page. They're general texts and your responsibility. To use your own:

    docker compose cp content/. app:/data/site/

Then change the copies: `privacy.html`, `terms.html` and `rules.md`. For example, to replace the privacy page with a file you wrote:

    docker compose cp privacy.html app:/data/site/privacy.html

Delete a copy to go back to the general one.

## Update

When a new version is out, the site owner sees a note in the chat. Nothing updates by itself: you choose when.

    ./backup.sh
    git pull
    ./setup.sh

The second time, `setup.sh` asks nothing and keeps everything. Open pages reload by themselves, but never during a call.

## Back up

    ./backup.sh

The chat stops for a moment, and a file with everything lands in `backups/`, next to a copy of your settings. **Copy both to another computer**: a backup on the same server doesn't help when the server breaks. They contain private messages and passwords, so keep them safe.

To put one back, here or on a new server:

    ./backup.sh restore backups/chat-2026-12-14-120000.tar.gz

On a new server, first copy the saved settings to `.env` and run `./setup.sh`.

## When something doesn't work

Look at what it says first: `docker compose ps` shows what's running, and `docker compose logs app` (or `proxy`, `livekit`) shows why not.

**The page doesn't open, or the browser says it's not secure.** The certificate couldn't be made. Check that the address points to your server (step 2) and that ports 80 and 443 are open (step 3). `docker compose logs proxy` says what went wrong. It keeps trying by itself.

**"address already in use" when starting.** Another web server is using port 80 or 443. Stop it, or use another server.

**The chat works, but joining voice doesn't.** Nearly always port 7882 UDP or 7881 TCP. Check the firewall and the router. Then compare the address in `docker compose logs livekit | grep "public IP"` with your real one; if it's wrong, set `PUBLIC_IP` in `.env` and run `./setup.sh`.

**At home: friends can join voice, but people in the house can't.** Your router can't send traffic for its own public address back inside ("NAT loopback" or "hairpin NAT"). Look for that setting. Without it, the simplest way is a rented server.

**Your provider doesn't give you a public IPv4 address** (often called CGNAT or DS-Lite). Friends then can't reach a server at home. Ask for one, or rent a server.

**Your home's IP changes now and then.** The chat notices within about two minutes and starts voice again. Your web address has to follow too: use a dynamic DNS service.

**Emoji look plain at first.** The animated ones are made on your server after the first start, which takes 10 to 15 minutes on a small one.

**You forgot the password.** It's in `.env`, at `ACCESS_PASSWORD`.

**Make a new invite link.** The old one stops working, and people who came in with it and have no account need the new one:

    docker compose exec app node scripts/invite.mjs --new

## Stop or remove it

    docker compose down        # stop; everything is kept
    docker compose down -v     # remove it with ALL messages, files and accounts, for good
