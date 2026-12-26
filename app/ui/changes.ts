// "What's new", shown when you click the version by the app's name. Written for people, not developers:
// one short line per change. Add an entry (newest first) with every release; the key is the version shown
// in the app ("v1." + the number of commits), so write the entry in the commit that becomes that version.
export const CHANGES: { v: string; date: string; items: string[] }[] = [
  { v: "v1.209", date: "26 Dec 2026", items: [
    "Someone too quiet? Click their name in a call and turn them up to 200%. Their screen's sound goes up to 200% too.",
  ] },
  { v: "v1.194", date: "14 Dec 2026", items: [
    "A big safety check. Whoever is removed from a room or blocked is now out of its call for good, and guessing passwords and codes is much harder.",
    "A new password signs you out on your other devices.",
    "Calls run on a newer, safer call server.",
  ] },
  { v: "v1.189", date: "14 Dec 2026", items: [
    "Nobody is just a letter anymore: everyone without a picture now has an animal. Click yours in your profile to pick another one, make a face of your own, or use a photo.",
    "For the site owner: choose animals or initials for people without a picture (Settings > This chat), and block someone (the shield, People).",
    "On phones, the closed side menu no longer leaves a grey shadow along the left edge.",
  ] },
  { v: "v1.171", date: "14 Dec 2026", items: [
    "The site owner can give the chat its own name, logo, colour and welcome words (Settings > This chat). A colour you picked yourself stays yours.",
  ] },
  { v: "v1.161", date: "14 Dec 2026", items: [
    "Like BBASHI Chat? Settings > About now has a link to leave a tip on Ko-fi. The chat stays free, and nothing is locked behind it.",
  ] },
  { v: "v1.159", date: "14 Dec 2026", items: [
    "New Credits page (Settings > About): the free projects BBASHI Chat is built with, and their licences.",
  ] },
  { v: "v1.158", date: "13 Dec 2026", items: [
    "Desktop app: if it starts before your internet is ready, it no longer stays empty. It says it can't reach the chat and opens by itself once it can. The icon by the clock also has Reload.",
  ] },
  { v: "v1.157", date: "9 Dec 2026", items: [
    "Smoother screens when several people share: the lighter copy of a screen (used on a slower line, or when screens are shown side by side) now runs at 30 frames a second instead of 15.",
  ] },
  { v: "v1.156", date: "9 Dec 2026", items: [
    "A shared screen's sound now starts muted for everyone watching. Click \"Hear sound\" on the screen to hear it; the speaker button mutes it again. You always hear the person talk.",
  ] },
  { v: "v1.155", date: "4 Dec 2026", items: [
    "Hiding someone's screen now also stops its sound for you. Show it again and the sound comes back. A popped-out screen keeps playing.",
  ] },
  { v: "v1.154", date: "4 Dec 2026", items: [
    "New setting in Settings > Voice: \"Join the call when I open a room\". Switched on, clicking a room puts you straight into its call (not when you're already in a call). It follows you to every device you're signed in on.",
  ] },
  { v: "v1.152", date: "3 Dec 2026", items: [
    "Stopping a recording puts it in the chat straight away with \"Saving the recording…\", so you can see it's safe. The sound appears there a moment later (about a minute for a long call), then the transcript.",
    "Only the person who started a recording can stop it. If they leave the call, it stops and saves by itself.",
  ] },
  { v: "v1.148", date: "3 Dec 2026", items: [
    "Invite guests to a private room: in the room's People, \"Invite a guest\" makes a link and a 6-digit code for one person. They need no account and no password, and they only see that room.",
    "You can give a guest a new code or remove them at any time; removing takes them out at once, even from a call.",
  ] },
  { v: "v1.146", date: "3 Dec 2026", items: [
    "Fixed: a recording made after an earlier one was deleted could go missing from the chat. It never happens now, and one that went missing is back.",
    "Recording's Stop button now says \"Stop & save\", and stopping tells you it is saved and on its way into the chat.",
  ] },
  { v: "v1.145", date: "2 Dec 2026", items: [
    "Desktop app: sharing a second screen no longer interrupts the first one.",
  ] },
  { v: "v1.143", date: "2 Dec 2026", items: [
    "Share more than one screen at once: while sharing, click the share button again and pick \"Another entire screen\" (your second monitor) or a window. Friends see them side by side; each of your previews has its own Stop.",
  ] },
  { v: "v1.142", date: "2 Dec 2026", items: [
    "Pick your microphone, speakers or camera right from the call: the little arrow on the mic and camera buttons (or a right-click) opens them, with a level bar to see your mic works.",
  ] },
  { v: "v1.138", date: "2 Dec 2026", items: [
    "Private channels can record their calls (voices only): the record button is next to the others in the call.",
    "Everyone sees a red Recording sign while it runs, and anyone joining is asked first.",
    "When it stops, the recording appears in the chat, followed a little later by a transcript of who said what. Click a line to hear it. Both are deleted after 30 days.",
  ] },
  { v: "v1.136", date: "30 Nov 2026", items: [
    "Your chosen microphone and camera are really used when you join again; no more picking another one and back.",
    "If your chosen microphone or camera is unplugged, the call takes the default one instead of staying silent, and finds yours again when it's back (even on another USB port).",
  ] },
  { v: "v1.135", date: "30 Nov 2026", items: [
    "A friend's shared screen has its own sound button: mute their game sound right from the video (just for you; you still hear them talk).",
  ] },
  { v: "v1.134", date: "30 Nov 2026", items: [
    "Settings → Voice: \"Show all microphones\" now really lists every mic by name in every browser, and says what to do when the browser blocks the mic.",
  ] },
  { v: "v1.133", date: "29 Nov 2026", items: [
    "Screen shares and cameras are much lighter on your computer: the graphics chip now does the work, like Discord, instead of the processor.",
    "Screen shares use less upload and data, about what Discord uses.",
    "Changing the sharpness in Settings while you share applies straight away.",
    "\"Max\" sharpness now really sends your screen's full size (it stopped at 1080p before).",
    "Volume moves in steps of 1% instead of 5%.",
  ] },
  { v: "v1.132", date: "29 Nov 2026", items: [
    "Closing the share chooser without picking no longer shows a red error.",
    "The invite-link note stays under menus and the emoji picker.",
    "The app looks for its own updates every hour and whenever the site updates, so fixes reach you sooner.",
  ] },
  { v: "v1.131", date: "29 Nov 2026", items: [
    "Tooltips have our own look everywhere, instead of the plain browser ones, and show a little quicker.",
  ] },
  { v: "v1.130", date: "29 Nov 2026", items: [
    "In the app (after its next update): choosing what to share opens right by the share button, with a picture of each window, the sharpness and the sound in one place.",
    "In a browser the share menu now points at its button too.",
  ] },
  { v: "v1.129", date: "29 Nov 2026", items: [
    "What's new points at the version it opened from, like Settings and your profile.",
  ] },
  { v: "v1.128", date: "29 Nov 2026", items: [
    "Your own mic button stays on your tile: green while you can be heard (click to mute), red when muted (click to unmute).",
  ] },
  { v: "v1.127", date: "29 Nov 2026", items: [
    "A little space between channels (and people in voice), so the one under your mouse never runs into the open one.",
  ] },
  { v: "v1.126", date: "29 Nov 2026", items: [
    "In the app, push to talk no longer shows the extra “Works in games” line.",
  ] },
  { v: "v1.125", date: "29 Nov 2026", items: [
    "Tidier spacing: the pop-up choices under Alerts no longer touch the line above, the mute key note fits on one line, and the invite link note reads properly on phones.",
  ] },
  { v: "v1.124", date: "29 Nov 2026", items: [
    "Terms, house rules and privacy open right inside the app, over a blurred background, instead of in a separate window.",
    "The email address in them shows and works again (it said “email protected”).",
  ] },
  { v: "v1.122", date: "29 Nov 2026", items: [
    "Terms of use and the house rules now have their own pages; coming in means agreeing to them (a one-time bar for everyone already here).",
    "Settings → App → About: the BBASHI website, house rules, terms, privacy and how to reach us.",
    "The privacy page says more: who can see what, how long things are kept, Cloudflare, and your rights.",
  ] },
  { v: "v1.120", date: "29 Nov 2026", items: [
    "Your screen preview has clear buttons: “Hide” (you keep sharing) and a red “Stop sharing”.",
    "Muted? Click the red mic on your own camera picture to switch your mic on.",
  ] },
  { v: "v1.119", date: "29 Nov 2026", items: [
    "Sharing without talking no longer looks like a voice call: it says “Sharing your screen”, “Camera on” or “Watching”.",
    "Stop the share (or turn the camera off) and you're out, nothing left to leave. Switch your mic on and it becomes a normal voice call.",
  ] },
  { v: "v1.118", date: "29 Nov 2026", items: [
    "When you share your screen, you now see a preview of it straight away, so you know it's going out. ✕ hides it.",
  ] },
  { v: "v1.117", date: "29 Nov 2026", items: [
    "On a computer, screens and cameras now sit in a column on the right, so the chat keeps its full height. Drag the edge between them to make the call wider or narrower.",
    "Voice without screens or cameras stays the small row on top; phones and narrow windows keep the call on top.",
  ] },
  { v: "v1.115", date: "29 Nov 2026", items: [
    "Share your screen or camera without joining to talk: the screen and camera buttons next to “Join voice” put you in with your mic off.",
    "Someone sharing? “Watch” lets you see it with your mic off. Click the mic any time to talk.",
    "Tidier share menu (Max no longer cut off) and a little more room in the account forms.",
  ] },
  { v: "v1.113", date: "29 Nov 2026", items: [
    "Backgrounds trimmed to the best three: Plain, Glow and Night sky.",
    "Night sky: the stars are scattered at random now, not in a grid.",
  ] },
  { v: "v1.111", date: "29 Nov 2026", items: [
    "Fixed: clicking next to a picture in the chat no longer opens it; only the picture itself does.",
  ] },
  { v: "v1.110", date: "29 Nov 2026", items: [
    "Your background now covers the whole app behind the chat, not just the messages; the channel list stays plain.",
  ] },
  { v: "v1.108", date: "29 Nov 2026", items: [
    "Profile: your email (or how you signed in) moved to the Account tab, and “Delete account” is a small grey link at the bottom.",
  ] },
  { v: "v1.107", date: "29 Nov 2026", items: [
    "Chat backgrounds: pick one in Profile → Look (Dots, Grid, Stripes, Glow, Waves, Contours, Game night, Night sky). Drawn faintly in your colour, just for you.",
  ] },
  { v: "v1.105", date: "29 Nov 2026", items: [
    "Ranks have badges now instead of signal bars: one, two, three stripes, then gold stripes with stars at the top.",
  ] },
  { v: "v1.103", date: "29 Nov 2026", items: [
    "Your rank explained (Profile → You): how many points to the next rank, your time in voice, days and messages, how points are earned, and all six ranks.",
  ] },
  { v: "v1.102", date: "29 Nov 2026", items: [
    "Settings and your profile keep the same size whichever tab you open, with a little pointer to the button they came from.",
    "Your profile has tabs too: You (picture, name, rank, sign out), Look (light or dark, colour) and Account (password, passkeys, email, delete).",
  ] },
  { v: "v1.101", date: "29 Nov 2026", items: [
    "Calmer settings: four short pages (Voice, Video, Alerts, App) instead of one long list. It opens on the page you used last.",
    "Switches instead of tick boxes, and a short note under a setting instead of ⓘ buttons.",
    "Shorter device names (no more “Default - … (Built-in)”).",
    "Your screen-share sharpness is in Settings → Video too.",
  ] },
  { v: "v1.99", date: "29 Nov 2026", items: [
    "The app download now sits at the bottom of the channel list, out of the way.",
  ] },
  { v: "v1.98", date: "29 Nov 2026", items: [
    "Tidier channel list: each section (Community, Private) has its own + to make a channel there; the separate “New channel” line is gone.",
  ] },
  { v: "v1.97", date: "29 Nov 2026", items: [
    "Opening the app no longer puts you in a channel: you pick where to go. (After an update it still brings you back to where you were.)",
  ] },
  { v: "v1.96", date: "29 Nov 2026", items: [
    "Cameras: drag the bar under them to give the chat its room back, or click Small for a row of little pictures. Remembered on each device.",
    "Pop out a friend's camera into its own window, like a screen (or full screen it).",
    "Fixed: a camera no longer freezes after being turned off and on.",
    "Screen shares stay smooth on a weak line: a bit softer instead of stuttering or freezing.",
    "Your own screen share is a small preview now, with no full screen (that used to mess up the page).",
  ] },
  { v: "v1.91", date: "28 Nov 2026", items: [
    "Your own channels: with an account, make up to 5. Public (everyone can join, listed under Community) or Private (only people you add; nobody else sees it).",
    "Private channels: add people by name, or send an invite link for friends who aren't here yet (works for a week). Remove people, hand it over, or leave.",
    "Report a message to the site owner: the flag next to it (or long-press on a phone).",
    "House rules: shown when you make a channel.",
    "Channel passwords are gone: private channels replace them.",
  ] },
  { v: "v1.90", date: "28 Nov 2026", items: [
    "The emoji picker opens much faster: emoji stand still until you point at one.",
    "If the emoji list can't load (for example during an update), it tries again by itself.",
    "Errors are short and plain now, instead of a wall of code.",
  ] },
  { v: "v1.87", date: "28 Nov 2026", items: ["Fixed: the animated emoji now show for everyone."] },
  { v: "v1.86", date: "28 Nov 2026", items: [
    "Animated emoji: they move in messages and reactions, and show big when a message is only emoji.",
    "A ☺ button by the message box: every emoji, with search and your recent ones.",
    "Our own emoji and stickers: add a picture or short GIF under “Ours”, and everyone can use it as :name:. Stickers show big.",
    "React with any emoji (or one of ours): + in the reaction row.",
  ] },
  { v: "v1.84", date: "28 Nov 2026", items: [
    "Joining voice shows “Joining voice…” and you appear in the channel straight away, so you know it's working.",
    "Joining is a little quicker.",
    "Fixed for good: you only ever show up once in the channel list (in voice, or where you last were).",
  ] },
  { v: "v1.83", date: "28 Nov 2026", items: ["Fixed: after reloading the page you no longer show up in two places for a while."] },
  { v: "v1.82", date: "28 Nov 2026", items: [
    "BBASHI Chat updates itself: after an update it reloads on its own (never in the middle of a call).",
    "Click the version number to see what's new.",
    "New messages and joins show up faster.",
  ] },
  { v: "v1.81", date: "28 Nov 2026", items: [
    "Reply to a message, react with an emoji, edit or delete your own.",
    "@mention someone (or @here): they get a notification and a gold @ by the channel.",
    "Desktop app: mute and deafen keys that work inside games.",
    "Phones: swipe right for channels, long-press a message for actions.",
    "A privacy page (link on the sign-in screen).",
  ] },
  { v: "v1.79", date: "28 Nov 2026", items: ["Your profile is simpler: who you are at the top, password and sign-in ways under Security."] },
  { v: "v1.78", date: "28 Nov 2026", items: ["Sign in or join with just your email, and Forgot password.", "Desktop app: Google/Discord/… sign-in opens in its own window you can close."] },
  { v: "v1.77", date: "28 Nov 2026", items: ["Choose how sharp your screen share is (720p to Max); hover a share to see its size.", "No more browser pop-ups or drop-downs: everything looks like BBASHI Chat."] },
  { v: "v1.74", date: "28 Nov 2026", items: ["Tidier profile: change or remove your picture right on it; a quieter theme picker."] },
  { v: "v1.71", date: "28 Nov 2026", items: ["Pick which pop-ups you get over games.", "The app opens faster."] },
  { v: "v1.69", date: "28 Nov 2026", items: ["Noise removal: crunching, typing and fans are taken out of your mic.", "Data saver for mobile data.", "Joins and leaves show up instantly."] },
  { v: "v1.48", date: "28 Nov 2026", items: ["Accounts (optional) and ranks.", "Sign in with Discord, Google, Apple or Microsoft."] },
  { v: "v1.45", date: "28 Nov 2026", items: ["Light Voice Chat is now BBASHI Chat, with a new logo."] },
];
