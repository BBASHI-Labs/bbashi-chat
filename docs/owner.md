# Looking after it

You [installed it](install.md) and made the first account. That makes you the **site owner**. This is what comes with it, and what's worth doing now and then.

## Your name and colours

**Settings > This chat**: the name, the logo, the colour and the welcome words on the way in. It also changes the browser tab and the icon on people's phones. Everyone sees it straight away. Only you have this page.

You also choose what people without a picture get: an animal, or their initials. Initials look calmer at work.

## Letting people in

- **The password** you chose during the install. One for everybody.
- **The invite link**: **Invite a friend** in the chat copies it. Everyone in the chat can do this, guests of a single room excepted.
- **A guest invitation** for someone who should see [only one room](rooms.md#guests-from-outside).

To stop the old password, change `ACCESS_PASSWORD` in `.env` and run `./setup.sh`. To stop the old link, [make a new one](install.md#when-something-doesnt-work). People who came in with the old one and have no account then need the new one.

## Your channels and theirs

Public channels you make belong to the chat itself. Everyone with an account can make up to five of their own, public or private.

## Reports

The shield icon is yours alone. It opens a list of what people reported and of every channel, private ones too. You can delete a message or a channel there, and look into a channel. Looking in is never secret: its members see that you're there, and you can't write.

## Block someone

Behind the same shield is the list of everyone with an account. **Block** puts a person out at once, on every device they're signed in on, also from a call. What they wrote stays. **Unblock** lets them back in.

Someone who knows the password could still come in as a guest on another device. So after blocking, [change the password and the link](#letting-people-in) too. That also keeps out people without an account.

## House rules, privacy and terms

Three pages come with the chat, linked from the sign-in page. They're general texts, and what they promise is your responsibility. [How to use your own](install.md#before-others-use-it).

## Once in a while

- **Back up**, and keep the copy on another computer. [How](install.md#back-up).
- **Update** when you see the note. [How](install.md#update). Security fixes only go into the newest version.
- **Update the server itself**, as its maker says.
- **Look at the disk** with `df -h`. Files stay until someone deletes them.

To be told when the chat is down, point a monitoring service at `https://your-address/api/health`. It answers `ok` as long as the chat, its database and the voice server all work.
