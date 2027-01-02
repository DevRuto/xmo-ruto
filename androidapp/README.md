# xmo-ruto for Android

Native Android companion for the self-hosted **xmo-ruto** webapp. It pairs with a running webapp server by address and then reads and writes the same library catalog through the webapp's `/api`: the same videos, resume positions, play counts, stars, ratings, collections, saved filters and background jobs.

The app is a standalone Gradle project and does not import anything from `webapp/`.

## Features

- **Pairing** — enter a server URL, sign in with the webapp account (username/password, HTTP Basic) or an API key (Bearer), verify `/api/auth/status` + `/api/health`, then save it on-device with DataStore. Re-pair, open the web UI in a browser, or forget the server from Settings.
- **Authenticated media** — the same Authorization header is attached to API calls, Coil thumbnails and Media3 playback (via `OkHttpDataSource`), so the locked webapp serves images, direct streams and HLS segments to the app.
- **Auto-update** — the app checks `GET /api/android/releases/latest` on startup and from Settings → About. When the server has a higher `versionCode`, an update dialog shows release notes and downloads the APK to the app cache with progress, then opens the system installer (`FileProvider` + `REQUEST_INSTALL_PACKAGES`). APKs are published from the web UI (Settings → Android app releases) or with `npm run publish:android`.
- **Upload videos** — pick one or more videos with the system document picker under Settings → Library → **Upload videos**; files stream to the webapp (`POST /api/library/uploads`) with per-file progress and land in the server's managed **Uploads** library folder (review queue or auto-import, per server settings).
- **Deck** — "Your deck." home screen with the On deck hero (resume bar, paused position), numbered Up next, Random with Reshuffle, Fresh from the scanner, Starred and Shelves rows built from the same `/api/stats` and `/api/videos` responses as the webapp.
- **Library** — FTS search, sort and order, a Shuffle chip for random order/reshuffle, folder, watch state (unplayed / in progress / played), minimum rating, starred, tag matching, saved filters, optimistic star toggles and paginated loading. A view toggle swaps between the standard video grid and a **Folders** pane with expandable subfolders (tap a folder to open its videos).
- **Creators** — browse the catalog as a portrait card grid with creator images, video counts and descriptions; rate creators 0–5 stars inline, filter by name or rating, sort by alphabet, date added, video count or rating, and tap a card to open the library filtered to that creator.
- **Collections** — browse, create, open and delete collections; play or open their videos in the shared grid.
- **Media3 ExoPlayer with OkHttp datasource** handles the playback strategy returned by `/api/videos/:id/playback`, sending the saved Authorization header for HLS playlists/segments and direct Range streams. Resume position, automatic play count on first playback, periodic progress saves, completion reset, pause/seek controls and a "Jump / Start over" resume strip.
- **Subtitles** — embedded tracks from Matroska/MP4 are available from the controller's subtitle button (Off plus text/bitmap tracks); subtitles render as white outlined text with a transparent background and keep embedded ASS colors/font sizes where Media3 supports them, rather than the closed-caption box.
- **Metadata** — star, rate 1–5, mark played, and inspect technical details.
- **Trash** — move a video from its detail screen to the server's Trash folder, then review it under Settings → Trash to restore the file to its original path or delete it forever (file and catalog record).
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
   - **Credentials:** choose **Username & password** and enter the owner account created in the webapp — the server seeds **admin / ruto** by default (`XMO_AUTH_USER`/`XMO_AUTH_PASSWORD` override; change it in Settings → Account) — or choose **API key** and paste a key created in the webapp under **Settings → API keys**.

The address and credential are only saved after `/api/auth/status` confirms the login and `/api/health` answers. There is no separate Android account; the app sends the saved credential (HTTP Basic or Bearer) on every API, thumbnail and media request. This is intentionally lightweight single-user auth over LAN HTTP.

### Publishing an update

1. Bump `versionCode` and `versionName` in `app/build.gradle.kts`, then build the release APK: `.\gradlew.bat assembleRelease` (requires the untracked `keystore.properties` + release keystore so it is signed with the production key). Never publish `app-debug.apk`: debug signing does not match the installed release app and updates fail with `INSTALL_FAILED_UPDATE_INCOMPATIBLE`.
2. In the webapp, create an API key (Settings → API keys), then either upload `app/build/outputs/apk/release/app-release.apk` in Settings → Android app releases, or from `webapp/` run:

   ```powershell
   $env:XMO_API_KEY = "xmo_..."
   npm run publish:android -- --apk ..\androidapp\app\build\outputs\apk\release\app-release.apk
   ```

3. On the device, open Settings → About and press **Check for updates** (the app also checks on launch). The update dialog downloads the APK and opens Android's installer. The APK must be signed with the same key as the installed build; release builds update release builds, debug builds only update debug builds.

### Network security

The manifest permits cleartext HTTP so that local LAN URLs such as `http://192.168.1.20:8420` work out of the box (`res/xml/network_security_config.xml`). This is intentional for a self-hosted companion app; prefer HTTPS when the server is reachable beyond your LAN. The webapp's auth is weak by design (no TLS, single account, Basic/Bearer over HTTP); use a TLS reverse proxy for untrusted networks.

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
│       │   ├── AndroidManifest.xml           # includes REQUEST_INSTALL_PACKAGES + FileProvider
│       │   ├── res/                          # fonts, adaptive icon, dark theme, network config, file_paths.xml
│       │   └── java/dev/xmoruto/app/
│       │       ├── MainActivity.kt           # edge-to-edge Compose host
│       │       ├── AppViewModel.kt           # pairing, preferences, update check/download/install
│       │       ├── XmoApplication.kt         # AppContainer + authenticated Coil image loader
│       │       ├── data/                     # DTOs, Auth.kt, video filter, URL helpers, XmoApi, DataStore
│       │       ├── ui/                       # AppRoot navigation, update dialog, shared components, theme, screens
│       │       └── util/                     # formatting helpers
│       └── test/                             # JVM unit tests (XmoApiTest, AuthTest, filters, URL, formatting)
├── gradle/libs.versions.toml         # version catalog
├── licenses/                         # SIL OFL texts for bundled fonts
├── README.md
└── AGENTS.md
```

The screens mirror the webapp routes: `deck`, `library` (with optional folder id and creator id), `creators`, `collections` → collection detail, `video/{id}`, and `settings`.

## API pairing notes

- Base URL is normalized (scheme added when missing, trailing slash and query/fragment removed); relative paths returned by the server, such as `/api/media/videos/4/hls/index.m3u8`, are resolved against it.
- Every protected request carries `Authorization: Basic base64(user:pass)` or `Authorization: Bearer xmo_...`, added by an OkHttp interceptor in `AppContainer`; `XmoApi` itself stays header-agnostic for unit tests.
- Device preference changes (blur previews, mute playback) stay on-device in DataStore; server URL + auth credential are stored there too (plain DataStore, matching the weak-auth model).
- Auto-update endpoints: `GET /api/android/releases/latest` returns `{id, versionCode, versionName, notes, sizeBytes, sha256, downloadUrl}` (404 when nothing is published), and `GET /api/android/releases/:id/download` streams the APK with `application/vnd.android.package-archive`. The download goes through the authenticated client to `cacheDir/updates/` and is verified only by HTTP success (the server also returns `X-Content-SHA256`).
- Filter query parameters mirror `webapp/packages/shared/src/filter.ts` (`q`, `tagsAll`, `tagsAny`, `tagsExclude`, `creators`, `collections`, `ratingMin`, `ratingMax`, `favorite`, `played`, `inProgress`, `rootId`, `minDurationMs`, `maxDurationMs`, `minHeight`, recorded/added date bounds, `sort`, `order`, `limit`, `offset`).
- Progress saves call `POST /api/videos/:id/progress` every few seconds while playing, on pause, and on leaving the player; `completed: true` resets the resume point when playback ends. The first time a video actually starts playing, the app calls `POST /api/videos/:id/played` once, matching the web player.
- Saved filters are decoded from the webapp's `filterJson` search-parameter object, so smart collections saved in the browser show up in the Android filter sheet.

## Known limits

- No offline download/cache; playback and metadata always come from the paired server.
- The app does not manage library folders, tags, creator details (names, descriptions, portraits) or creation/deletion, bulk edits, filename rules or the review queue; use the webapp for those. Creator portraits are read-only on Android and load from `GET /api/media/creators/:id/image`; star ratings can be changed on the Creators screen (`PATCH /api/creators/:id`). Scan and maintenance jobs can be triggered from Settings.
- One paired server at a time. Switching servers reloads the app against the new catalog.
- No casting, picture-in-picture or background playback service; playback pauses when the app goes to the background.
- Codec support for direct/HLS playback depends on the device's MediaCodec decoders; the webapp decides direct vs. HLS and remux vs. transcode.
- The release build reads signing details from an untracked `androidapp/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`) and is unsigned/not minified when that file is absent. Add a signing config and enable shrinking before distributing. Android only installs an update APK in place when it is signed with the same key as the installed app; debug builds can only update debug builds.
- Auto-update requires the `REQUEST_INSTALL_PACKAGES` permission and the user to allow "install unknown apps" for xmo-ruto the first time; Android always requires a tap to confirm each install.

## Fonts

`Bricolage Grotesque` and `JetBrains Mono` are redistributed under the SIL Open Font License 1.1. License texts are in `licenses/OFL-BricolageGrotesque.txt` and `licenses/OFL-JetBrainsMono.txt`.
