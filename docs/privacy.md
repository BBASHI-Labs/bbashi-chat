# Who can see what

Privacy is easy to promise. This page says exactly how it works, including what you have to trust.

## In short

| | The people in a channel | Other people in the chat | Whoever runs the server | BBASHI Labs, who make it |
|---|---|---|---|---|
| Public channels | yes | yes | yes | no |
| Private channels | yes | no | yes, if they look | no |
| Calls and screens | yes, while you're in them | public channels: if they join | technically possible | no |
| Recordings | yes, for 30 days | no | yes | no |
| Your email address | no | no | yes | no |

## You trust whoever runs the server

Everything is kept on their server: messages, files, recordings, accounts. Passwords are scrambled, so nobody can read them, but the rest can be opened by someone who controls that computer.

In the chat itself, the site owner can look into any channel, private ones too, to keep the house rules. Members see when they do.

So join servers of people you trust. If that isn't possible, run your own.

## On the way

Pages, messages and files travel over https. Voices, cameras and screens are encrypted between you and the server. They are **not encrypted end to end**: the server passes them on, and has to be able to open them to do so.

## Recordings

Calls are never recorded in secret by the chat. Only private channels can be recorded, everyone sees a red sign, and anyone who joins later is asked. Nobody can stop a person from recording their own screen with another program, here or anywhere else.

## What leaves the server

- **No statistics, no ads, no tracking.** We don't know who runs or uses BBASHI Chat.
- **A look for updates.** Once a day at most, when the site owner is there, the server asks GitHub whether a new version exists. It sends nothing about the people. It can be [switched off](settings.md#your-chat).
- **Finding its own address.** The voice server has to know the server's public address, and keeps asking a public service for it. Set `PUBLIC_IP` and it doesn't ask.
- **The "Continue with" buttons**, if the owner set them up and you use one: that service then knows you signed in here.
- **Sign-in emails**, if the owner set them up, go through their mail server.

The desktop app looks for its own updates on GitHub, and on our server if GitHub doesn't answer. As with any website, they see the address the question comes from, and nothing about your chat.

## How long things stay

| What | Until |
|---|---|
| Messages and files | someone deletes them |
| Recordings and their text | 30 days, or sooner |
| Your account | you delete it |
| The server's technical notes, which can include IP addresses | newer ones replace them |
| Backups | whoever runs the server deletes them |

## Check it yourself

Everything that runs is [open for anyone to read](https://github.com/BBASHI-Labs/bbashi-chat). Found a security problem? Please [tell us privately](https://github.com/BBASHI-Labs/bbashi-chat/blob/main/SECURITY.md).
