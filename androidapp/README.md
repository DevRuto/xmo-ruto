# xmo-ruto for Android

Native Android companion for the self-hosted **xmo-ruto** webapp. It pairs with a running webapp server by address and then reads and writes the same library catalog through the webapp's `/api`: the same videos, resume positions, play counts, stars, ratings, markers, collections, saved filters and background jobs.

The app is a standalone Gradle project and does not import anything from `webapp/`.

## Features

- **Pairing** — enter a server URL, verify `/api/health`, then save it on-device with DataStore. Re-pair, open the web UI in a browser, or forget the server from Settings.
- **Deck** — "Your deck." home screen with the On deck hero (resume bar, paused position), numbered Up next, Random with Reshuffle, Fresh from the scanner, Starred and Shelves rows built from the same `/api/stats` and `/api/videos` responses as the webapp.
- **Library** — FTS search, sort and order, folder, watch state (unplayed / in progress / played), minimum rating, starred, markers, tag matching, saved filters, optimistic star toggles and paginated loading.
- **Collections** — browse, create, open and delete collections; play or open their videos in the shared grid.
- **Playback** — Media3 ExoPlayer handles the playback strategy returned by `/api/videos/:id/playback`: direct HTTP Range streaming or HLS remux/transcode. Resume position, automatic play count on first playback, periodic progress saves, completion reset, pause/seek controls and a "Jump / Start over" resume strip.
- **Markers and metadata** — add a marker at the playhead, jump to or delete markers, star, rate 1–5, mark played, and inspect technical details.
- **Jobs** — trigger library scan, thumbnail rebuild, sprite rebuild and cache cleanup; watch active progress and recent job history, and cancel the active job.
- **Preferences** — blur previews (press and hold a card to peek) and start playback muted; both persist on-device.
- **Replay-deck identity** — warm graphite, amber signal colour, mint status accents, Bricolage Grotesque display type and JetBrains Mono labels, bundled as variable fonts under the SIL Open Font License (see `licenses/`).

## Requirements

- Android Studio (or a JDK 17+ and the Android SDK) with **Android SDK Platform 36** and **Build-Tools 36** installed.
- An emulator or device on **Android 8.0 (API 26)** or newer.
- A running xmo-ruto webapp (`webapp/` in this workspace) on port 8420 by default.

The Gradle wrapper pins Gradle 9.9.4 and the build uses AGP 9.5.3 with Android's built-in Kotlin (2.2.10).

## Quick start

1. Start the webapp (from the workspace root):

   ```powershell
   cd webapp
   npm install
   npm run build
   npm start          # http://127.0.0.1:8420
   ```

   For a physical phone on the same network, bind the server to all interfaces before starting it and allow port 8420 through the computer firewall:

   ```powershell
   $env:XMO_HOST = "0.0.0.0"
   npm start
   ```

2. Build and install the Android app:

   ```powershell
   cd androidapp
   .\gradlew.bat assembleDebug
   adb install -r app\build\outputs\apk\debug\app-debug.apk
   ```

   If `JAVA_HOME` is not set on Windows, point it at Android Studio's bundled JDK first:

   ```powershell
   $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
   $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
   ```

3. Open **xmo-ruto** on the device and pair:
   - **Android emulator:** keep the prefilled `http://10.0.2.2:8420` (the emulator's alias for the host machine) and press **Test & pair**.
   - **Physical device:** enter `http://<computer-LAN-IP>:8420`, for example `http://192.168.1.20:8420`.
   - **Remote / HTTPS:** enter the HTTPS origin or reverse-proxy base path (for example `https://deck.example.com/xmo`). The endpoint paths are appended to that base.

The address is only saved after `GET /api/health` answers successfully. Pairing has no account or pairing code because the current webapp API has no authentication; use it on a network you trust and do not expose the server to the public internet without a reverse proxy that adds access control.

### Network security

The manifest permits cleartext HTTP so that local LAN URLs such as `http://192.168.1.20:8420` work out of the box (`res/xml/network_security_config.xml`). This is intentional for a self-hosted companion app; prefer HTTPS when the server is reachable beyond your LAN.

## Scripts and commands

Run all commands from `androidapp/` with `JAVA_HOME` and `ANDROID_HOME` set (see above).

| Command | Purpose |
| --- | --- |
| `.\gradlew.bat assembleDebug` | Build the debug APK at `app/build/outputs/apk/debug/app-debug.apk` |
| `.\gradlew.bat installDebug` | Build and install on the connected emulator/device |
| `.\gradlew.bat testDebugUnitTest` | Run JVM unit tests (filters, URL handling, formatters, API contract against a local HTTP stub) |
| `.\gradlew.bat lintDebug` | Run Android lint |
| `.\gradlew.bat clean` | Remove build outputs |

On macOS/Linux use `./gradlew` instead of `.\gradlew.bat`.

There are no required environment variables at runtime. Build-time SDK location can come from `ANDROID_HOME` or an untracked `local.properties` (`sdk.dir=...`).

## Project layout

```
androidapp/
├── app/
│   ├── build.gradle.kts              # app module, dependencies, SDK levels
│   └── src/
│       ├── main/
│       │   ├── AndroidManifest.xml
│       │   ├── res/                  # fonts, adaptive icon, dark theme, network config
│       │   └── java/dev/xmoruto/app/
│       │       ├── MainActivity.kt   # edge-to-edge Compose host
│       │       ├── AppViewModel.kt   # pairing + persisted preferences
│       │       ├── XmoApplication.kt # AppContainer + Coil image loader
│       │       ├── data/             # DTOs, video filter, URL helpers, XmoApi, DataStore
│       │       ├── ui/               # AppRoot navigation, shared components, theme, screens
│       │       └── util/             # formatting helpers
│       └── test/                     # JVM unit tests
├── gradle/libs.versions.toml         # version catalog
├── licenses/                         # SIL OFL texts for bundled fonts
├── README.md
└── AGENTS.md
```

The screens mirror the webapp routes: `deck`, `library` (with optional folder id), `collections` → collection detail, `video/{id}`, and `settings`.

## API pairing notes

- Base URL is normalized (scheme added when missing, trailing slash and query/fragment removed); relative paths returned by the server, such as `/api/media/videos/4/hls/index.m3u8`, are resolved against it.
- Filter query parameters mirror `webapp/packages/shared/src/filter.ts` (`q`, `tagsAll`, `tagsAny`, `tagsExclude`, `creators`, `collections`, `ratingMin`, `ratingMax`, `favorite`, `played`, `inProgress`, `rootId`, `hasMarkers`, `minDurationMs`, `maxDurationMs`, `minHeight`, recorded/added date bounds, `sort`, `order`, `limit`, `offset`).
- Progress saves call `POST /api/videos/:id/progress` every few seconds while playing, on pause, and on leaving the player; `completed: true` resets the resume point when playback ends. The first time a video actually starts playing, the app calls `POST /api/videos/:id/played` once, matching the web player.
- Saved filters are decoded from the webapp's `filterJson` search-parameter object, so smart collections saved in the browser show up in the Android filter sheet.

## Known limits

- No offline download/cache; playback and metadata always come from the paired server.
- The app does not manage library folders, tags, creators, bulk edits, filename rules or the review queue; use the webapp for those. Scan and maintenance jobs can be triggered from Settings.
- One paired server at a time. Switching servers reloads the app against the new catalog.
- No casting, picture-in-picture or background playback service; playback pauses when the app goes to the background.
- Codec support for direct/HLS playback depends on the device's MediaCodec decoders; the webapp decides direct vs. HLS and remux vs. transcode.
- The release build is unsigned/not minified by default. Add a signing config and enable shrinking before distributing.

## Fonts

`Bricolage Grotesque` and `JetBrains Mono` are redistributed under the SIL Open Font License 1.1. License texts are in `licenses/OFL-BricolageGrotesque.txt` and `licenses/OFL-JetBrainsMono.txt`.
