# Credits

BBASHI Chat is built with the work of many others. Thank you.

The full licence texts are in [public/licenses.txt](public/licenses.txt). This page is made by `npm run credits` from `credits.json`.

## Voice and screens

- **[LiveKit](https://livekit.io)** by LiveKit, Inc. (Apache 2.0): carries everyone's voice, camera and screen
- **[RNNoise](https://github.com/xiph/rnnoise)** by Jean-Marc Valin, Mozilla, Xiph.Org (BSD): removes background noise from the microphone
- **[web-noise-suppressor](https://github.com/sapphi-red/web-noise-suppressor)** by 翠 / green (MIT): brings RNNoise to the browser (with rnnoise-wasm by Shiguredo, Apache 2.0)
- **[FFmpeg](https://ffmpeg.org)** by the FFmpeg developers (LGPL / GPL): turns call recordings into sound files
- **[Scriberr](https://github.com/rishikanthc/Scriberr)** by Rishikanth Chandrasekaran and contributors (MIT): writes the transcripts, as a separate program (optional)

## Look

- **[Noto Emoji Animation](https://googlefonts.github.io/noto-emoji-animation/)** by Google (CC BY 4.0): the animated emoji, made smaller for chat

## The app

- **[Next.js](https://nextjs.org)** by Vercel (MIT): runs the site
- **[React](https://react.dev)** by Meta and contributors (MIT): draws the screens
- **[Node.js](https://nodejs.org)** by the OpenJS Foundation and contributors (MIT): runs the server
- **[SQLite](https://sqlite.org)** by D. Richard Hipp and contributors (public domain): keeps the messages
- **[Caddy](https://caddyserver.com)** by Matt Holt and contributors (Apache 2.0): the front door of the server
- **[SimpleWebAuthn](https://simplewebauthn.dev)** by Matthew Miller (MIT): signing in with a passkey
- **[Nodemailer](https://nodemailer.com)** by Andris Reinman (MIT-0): sends the sign-in emails

## Desktop apps

- **[Electron](https://www.electronjs.org)** by the OpenJS Foundation and contributors (MIT): the app's window (with Chromium)
- **[electron-builder and electron-updater](https://www.electron.build)** by Vladimir Krivosheev and contributors (MIT): the installers and updates
- **[libuiohook](https://github.com/kwhat/libuiohook)** by Alexander Barker (LGPL 3.0): push to talk inside games
- **[uiohook-napi](https://github.com/SnosMe/uiohook-napi)** by Alexander Drozdov (MIT): connects libuiohook to the app
- **[systray, websocket, go and dbus](https://go.dev)** by Fyne, Coder, the Go Authors, Georg Reinke (Apache 2.0, ISC, BSD): the small push-to-talk helper for Windows
