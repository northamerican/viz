<img alt="viz" width="300" src="https://i.imgur.com/EGZl7PI.png"> 

# viz - music video box
Live music video streams for spotify and youtube playlists.

## Build
- Run `npm install`
- The `postinstall` step downloads the `yt-dlp` binary into `node_modules/youtube-dl-exec/bin` and applies the patches in `patches/`

## Usage
- Run `npm run server`
- Open `http://127.0.0.1:1989` in Safari on the machine running the server (required for sign-in, see Config)
- Stream via AirPlay using Safari. Stream URLs use the machine's LAN address
  (printed at startup), because AirPlay receivers fetch the stream themselves.
- The server listens on all interfaces, so anyone on the same network can open the app
  and use the signed-in accounts. Avoid running it on untrusted networks.

## Production
- Run `npm run prod`: builds the pages, then starts the server serving them
  (faster page loads, especially for guests on phones). Same URLs and logs as
  `npm run server`, but code changes need another `npm run prod`.
- Downloaded videos live in `media/hls/`.

## Demo
- In active development. Coming soon 8)

## Config
Configure auth access for 3rd party services at:
- console.cloud.google.com -> youtube data api v3
- developer.spotify.com/dashboard
- Copy `.env.example` to `.env` with api keys
- Sign into youtube.com, with an account that will not be used regularly in case of ban.
- Register these exact OAuth redirect URIs:
  - Google Cloud console: `http://127.0.0.1:1989/token/youtube`
  - Spotify dashboard: `http://127.0.0.1:1989/token/spotify`
- OAuth requires a loopback redirect, so start sign-in from the machine running the server
  (`http://127.0.0.1:1989`). Google rejects raw/LAN IP redirect URIs, and Spotify rejects
  `localhost` (only the `127.0.0.1` literal is allowed).
- While the Google OAuth consent screen is in **Testing**, add every Google account you sign in
  with as a **test user** (APIs & Services → OAuth consent screen → Audience → Test users), or
  sign-in fails with `Error 403: access_denied`.

## YouTube downloads (yt-dlp)
Video downloads shell out to [yt-dlp](https://github.com/yt-dlp/yt-dlp) via
[youtube-dl-exec](https://github.com/microlinkhq/youtube-dl-exec), using
`--cookies-from-browser safari` so downloads are authenticated with the Safari session.

- Verified working in November 2026 with `yt-dlp 2026.11.23` on Node 26.
- YouTube changes frequently, so keep `yt-dlp` current:
  `npm install youtube-dl-exec@latest` (or re-run
  `node node_modules/youtube-dl-exec/scripts/postinstall.js`) to fetch the newest binary.
  Run `./node_modules/youtube-dl-exec/bin/yt-dlp --version` to check it.
- On macOS, reading Safari's cookies requires Full Disk Access. Grant it to the terminal
  (or editor) that runs `npm run server`, otherwise yt-dlp fails with
  `Operation not permitted: .../Cookies.binarycookies`.

## Troubleshooting
- AirPlay shows a blank screen with a time bar that never advances (while the same stream
  plays in Safari) — Apple TV only accepts HLS with AAC audio at 48 kHz or lower, and it
  requires the `#EXTINF` comma that Safari tolerates.
- If it still spins, the receiver can't reach the stream. Run `npm run server -- --requests` and
  watch for `/m3u8` requests from the Apple TV's IP; media URLs use the LAN address even when
  the page is open at `127.0.0.1`, since AirPlay receivers fetch the stream themselves.
- `.../youtube-dl-exec/bin/yt-dlp: No such file or directory` — the binary wasn't
  downloaded. Run `npm install` (or the postinstall command above).
- `TypeError: Cannot read properties of undefined (reading 'prototype')` in
  `buffer-equal-constant-time` — Node 26 removed `SlowBuffer`. `npm install` applies
  `patches/buffer-equal-constant-time+1.0.1.patch` through `patch-package` to fix it.

## Tech stack
- [node](https://nodejs.org/en)
- [express](https://expressjs.com/)
- [typescript](https://www.typescriptlang.org/)
- [vite](https://vitejs.dev/)
- [vue](https://vuejs.org/)
- [tsx](https://github.com/privatenumber/tsx)
- [yt-dlp](https://github.com/yt-dlp/yt-dlp)
- [ffmpeg](https://github.com/eugeneware/ffmpeg-static)
- [lowdb](https://github.com/typicode/lowdb)
- [telefunc](https://github.com/brillout/telefunc)
