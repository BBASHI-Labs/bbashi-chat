# Settings

They are in the file `.env`, made by `./setup.sh`. After a change, run `./setup.sh` again. Put values with spaces or special characters in 'single quotes'.

## Your chat

| Setting | What it does |
|---|---|
| `DOMAIN` | your chat's web address |
| `ACCESS_PASSWORD` | the password your friends type to get in. When you change it, people who came in with the old one and have no account need the new one |
| `SITE_NAME` | what your chat is called, everywhere. A name set in the chat itself (Settings > This chat, with the logo, colour and welcome words) wins over this one |
| `SITE_OPERATOR`, `SITE_PLACE` | who runs it and where: privacy page, terms and About |
| `SITE_CONTACT` | email address for questions and reports |
| `SITE_HOMEPAGE` | your website, linked from About (starts with `https://`) |
| `MAX_UPLOAD_MB` | the biggest file someone can send (200) |
| `UPDATE_CHECK` | `on`: the site owner sees a note in the chat when a new version is out. Your server asks GitHub for it at most once a day, and sends nothing about you or your people. `off`: it never asks |
| `PUBLIC_IP` | your server's public IP, only if it isn't found by itself |

`LIVEKIT_API_SECRET` and `LIVEKIT_WEBHOOK_SECRET` are made by `setup.sh`. Never share them.

## Sign-in links by email

Lets people sign in without a password and reset a forgotten one. Works with any mail server that offers STARTTLS.

| Setting | Example |
|---|---|
| `SMTP_HOST` | `smtp.example.com` |
| `SMTP_PORT` | `587` |
| `SMTP_USER` | `chat@example.com` |
| `SMTP_PASS` | the mailbox's password |
| `MAIL_FROM` | `'Our Chat <chat@example.com>'` (default: your chat's name and `SMTP_USER`) |

## "Continue with" buttons

Each button shows once its settings are filled in. You register your chat with the service, which gives you an ID and a secret. Give it this return address, with your own domain and the name from the table:

    https://chat.example.com/api/account/oauth/NAME/callback

| Service | NAME | Where | Settings |
|---|---|---|---|
| Discord | `discord` | [Developer Portal](https://discord.com/developers/applications) | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` |
| Google | `google` | [Cloud Console](https://console.cloud.google.com/apis/credentials) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Microsoft | `microsoft` | [Entra admin center](https://entra.microsoft.com) | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` |
| Apple | `apple` | [Developer account](https://developer.apple.com/account) (paid) | `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` |

For Apple, put the key file in `APPLE_PRIVATE_KEY` on one line, with `\n` where each line ended.

## Transcripts of recordings

Recording works without this. For written transcripts, run [Scriberr](https://github.com/rishikanthc/Scriberr), a free program, on your server or another computer it can reach. It isn't part of the installer. Then fill in `SCRIBERR_URL` (its address) and `SCRIBERR_API_KEY` (made in Scriberr's settings), and run `./setup.sh` again.

When a recording stops, each person's voice goes to your Scriberr, the text comes back into the chat with the right names, and Scriberr's copies are deleted. Nothing goes to any other service.

| Setting | What it does |
|---|---|
| `SCRIBERR_DEVICE` | `cuda` when Scriberr's computer has an NVIDIA graphics card (that's what we use), `cpu` when it doesn't: slower, with a smaller model. We haven't tested `cpu` ourselves yet. |
| `SCRIBERR_MODEL` | another Whisper model (normally `large-v3`, or `small` with `cpu`) |
