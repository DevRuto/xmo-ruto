# AGENTS.md — androidapp

Native Android companion for the xmo-ruto webapp. Kotlin + Jetpack Compose (Material 3) client for the webapp's REST API. Keep this app self-contained: do not import from `webapp/` or write into its `data/` or `videos/`; contract changes are mirrored by copying types and updating tests here.

## Commands

Run from `androidapp/`. Gradle needs a JDK 17+ and the Android SDK (Platform 36, Build-Tools 36). On Windows, if `JAVA_HOME` is unset:

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
```

| Task | Command |
| --- | --- |
| Unit tests (JVM) | `.\gradlew.bat testDebugUnitTest` |
| Kotlin compile | `.\gradlew.bat compileDebugKotlin` |
| Debug APK | `.\gradlew.bat assembleDebug` |
| Install on emulator/device | `.\gradlew.bat installDebug` |
| Android lint | `.\gradlew.bat lintDebug` |

The debug APK is `app/build/outputs/apk/debug/app-debug.apk`. The Gradle wrapper is Gradle 9.9.4; AGP 9.5.3 uses built-in Kotlin 2.2.10 (do not add `org.jetbrains.kotlin.android`). Compose compiler and serialization plugin versions are pinned to the Kotlin version in `gradle/libs.versions.toml`.

## Layout

```
app/src/main/java/dev/xmoruto/app/
├── MainActivity.kt             edge-to-edge host; routes between Splash, Pairing and AppRoot
├── AppViewModel.kt             pairing + preferences + update check/download/install state
├── XmoApplication.kt           creates AppContainer; configures Coil's OkHttp image loader
├── data/
│   ├── Auth.kt                 AuthMode/AuthConfig -> Authorization header (Basic or Bearer)
│   ├── Models.kt               @Serializable DTOs mirroring webapp/packages/shared types
│   ├── VideoFilter.kt          filter -> query params and saved-filter JSON parsing
│   ├── UrlUtils.kt             base URL normalization, relative URL resolution, thumbnails
│   ├── XmoApi.kt               OkHttp + kotlinx.serialization API client, release download, ApiException
│   ├── SettingsStore.kt        DataStore prefs: server URL, auth mode/username/secret, blur, mute
│   ├── AppContainer.kt         settings, authenticated OkHttp clients (api/image/media), pair()
│   └── ApiUtils.kt             apiOrDefault helper
├── ui/
│   ├── AppRoot.kt              Scaffold + bottom bar + NavHost + update dialog
│   ├── ViewModelSupport.kt     rememberAppViewModel (ViewModel keys include baseUrl)
│   ├── theme/Theme.kt          colours, typography, fonts, Material theme
│   ├── components/             Shared.kt (cards, buttons, chips, fields, states) + VideoCard.kt
│   ├── pairing/                PairingScreen + PairServerDialog (URL, username/password or API key)
│   ├── deck/                   DeckViewModel + DeckScreen (On deck, rows, shelves, scan)
│   ├── library/                LibraryViewModel + LibraryScreen (search, chips, filter sheet, grid)
│   ├── creators/               CreatorsViewModel + card grid with ratings/sort, plus CreatorDetailScreen (portrait, rating, videos, delete creator + videos permanently via the server `delete-creator` job)
│   ├── collections/            CollectionsViewModel + list/detail screens
│   ├── video/                  VideoViewModel + VideoScreen (ExoPlayer with OkHttpDataSource, actions)
│   ├── settings/               SettingsViewModel + SettingsScreen (connection, jobs, uploads entry, updates, switches)
│   └── upload/                 UploadViewModel + UploadScreen (SAF document picker, streaming upload with progress)
└── util/Formatters.kt          duration/size/bitrate/date/relative/count formatting
```

Tests live in `app/src/test/java/dev/xmoruto/app/` (`data/`, `util/`). `XmoApiTest` runs the client against a JDK `HttpServer` stub, so it needs no emulator or network; `AuthTest` checks Basic/Bearer header encoding.

## Conventions

- **Package** is `dev.xmoruto.app`. App name is `xmo-ruto`.
- **SDK levels** are `minSdk 26`, `compileSdk 36`, `targetSdk 36` (Android 8.0+). Java/Kotlin target is 17.
- **Dependencies** stay in the version catalog (`gradle/libs.versions.toml`). Use Compose Material 3, icons-extended only where needed, OkHttp 5, kotlinx.serialization, Coil 3 with the OkHttp fetcher, DataStore Preferences and Media3 (ExoPlayer + HLS + `media3-datasource-okhttp`). Avoid adding Retrofit/Moshi/Hilt; the app deliberately uses a small hand-written client and manual ViewModel factories.
- **Replay-deck theme:** colours and fonts come from `ui/theme/Theme.kt` (graphite surfaces, amber primary, mint success, Bricolage Grotesque display, JetBrains Mono labels). Use the shared components in `ui/components/Shared.kt` (`XmoCard`, `XmoChip`, `PrimaryButton`, `SecondaryButton`, `ErrorBanner`, `EmptyState`, `SectionLabel`, `Kicker`, `MonoLabel`, `XmoTextField`, …) instead of ad-hoc Material widgets.
- **ViewModel creation:** use `rememberAppViewModel("name:$baseUrl") { ... }` so switching servers creates fresh state. `baseUrl` is part of every key. ViewModels own screen state via `StateFlow`, and screens collect with `collectAsStateWithLifecycle`.
- **Loading lifecycle:** ViewModels load in `init`; screens call `LifecycleEventEffect(Lifecycle.Event.ON_RESUME)` to refresh when returning from a detail screen or another tab. Refresh functions guard against overlapping initial loads (`refreshing`/`loading`). Keep those guards when adding refresh paths.
- **No `android.util.Log` in data layer:** `XmoApi`, filters and URL helpers are plain JVM-testable Kotlin. Keep UI/Android-only calls out of them.
- **Formatting** belongs in `util/Formatters.kt` (wall-clock timestamps are formatted in UTC, like the webapp, so filename-derived dates never shift). Keep helpers pure for tests.
- **Strings** are inline English, matching the rest of the workspace; there is no localization resource layer beyond `app_name`.

## API contract and cautions

- **DTO parity:** copy field names exactly from `webapp/packages/shared/src/types.ts`; unknown/extra JSON fields are ignored (`ignoreUnknownKeys = true`) and missing fields have defaults. IDs are `Long`. When the webapp adds a field used by the app, update `Models.kt`, add a decode fixture in `XmoApiTest`, and run tests.
- **JSON config:** `XmoJson` uses `explicitNulls = false` and `encodeDefaults = false`. Request data classes therefore omit null/default fields, which the server's zod schemas expect. For partial PATCHes such as favourite/rating, use `VideoPatch.toJson()` (a `buildJsonObject`) so only set fields are sent; do not send an object full of nulls. For `completed = null` progress saves, `completed` is omitted; `completed = true` is sent on completion.
- **Filter params:** `VideoFilter.queryParams()` must stay in sync with `webapp/packages/shared/src/filter.ts` (same names, comma-separated id lists, booleans as `true`/`false`, `limit` always present, `offset` only when > 0). `VideoFilter.fromSavedFilter` parses the webapp's saved `filterJson` search object. `VideoFilterTest` covers both.
- **Progress/played semantics:** `POST /api/videos/:id/progress` saves the resume position and resets it to 0 when `completed: true`. `POST /api/videos/:id/played` increments `play_count`; it must be called once when playback first starts (`VideoViewModel.onPlaybackStarted`) and by the manual "Mark played" button. Do not call `/played` from periodic progress saves.
- **Deletion jobs:** every delete action on the server is a queued job returning a `JobDto`: `DELETE /api/videos/:id` queues `trash-video` (flags the video for deletion), `DELETE /api/trash/:id` queues `delete-video` (permanently removes the source file, derived previews and DB record), `DELETE /api/trash` queues `empty-trash` (permanently deletes all flagged videos; the Trash screen's Empty trash button), `DELETE /api/creators/:id` queues `delete-creator` with `deleteVideos: false` (creator record and portrait only), and `POST /api/creators/:id/delete-videos` queues `delete-creator` with `deleteVideos: true` (also permanently deletes linked live/trashed videos, files and trashed copies). Android's video, trash and creator detail screens poll `GET /api/jobs/:id` for progress/message and refresh or navigate on completion; do not restore synchronous deletes or the old client-side trash/delete loop.
- **Misaka:** `GET /api/misaka/status` (`configured`, `path`, `rootId`) gates the "Move to Misaka" option on the video and creator detail screens; `POST /api/videos/:id/move-to-misaka` and `POST /api/creators/:id/move-to-misaka` return a `JobDto` and the ViewModels poll `GET /api/jobs/:id` until it finishes (updating the notice with job message/progress, then refreshing the video/creator so `onMisaka` updates) without resetting the player URL. `VideoSummary`/`VideoDetail` carry `onMisaka` (drives the MISAKA label) and `LibraryRootDto` carries `kind` (`library`/`misaka`). Playback URLs are unchanged by a move because file ids stay the same.
- **Playback URLs:** `GET /api/videos/:id/playback` returns a server-relative `url`, a `strategy` (`direct` or HLS) and `subtitles` (`PlaybackInfo.subtitles`, metadata only; Android uses ExoPlayer's embedded tracks). Resolve the URL with `api.absoluteUrl(...)` before handing it to ExoPlayer. `XmoApi.playback` sends `?native=1` so the server returns `direct` for Matroska (plus hevc/mpeg4/ac3/eac3/flac) and ExoPlayer sees embedded text/bitmap subtitle tracks; `VideoScreen` keeps the existing preference for a supported text track over a selected bitmap track. Subtitles use a custom `CaptionStyleCompat` (white text, transparent background/window, black outline, embedded ASS colors/font sizes) instead of the CC-style black box, and `PlayerView.setShowSubtitleButton(true)` exposes Media3's built-in subtitle picker (Off + supported text tracks). When the response is `direct`, `VideoViewModel` also stores the HLS URL as a fallback and `VideoScreen` switches to it on decoder/container playback errors. Media3's HLS module is kept for that fallback and for older servers that ignore `native`. ExoPlayer uses `OkHttpDataSource.Factory(container.mediaClient)` (not the default HTTP stack) so the Authorization header is present on streams, manifests and segments too. Do not hardcode file paths.
- **Cleartext HTTP:** `usesCleartextTraffic="true"` and `res/xml/network_security_config.xml` intentionally allow HTTP to LAN addresses like `http://192.168.1.20:8420`. Do not "fix" this by blocking cleartext without updating pairing docs/tests; the webapp uses weak HTTP-friendly auth.
- **Authentication:** pairing validates credentials against `GET /api/auth/status` (`authenticated == true`, `setupRequired == false`) before saving. The webapp seeds `admin` / `ruto` by default. Users choose username/password (HTTP Basic, stored in DataStore) or an API key (Bearer, created in webapp Settings → API keys). `AppContainer`'s `authInterceptor` adds the header to the API, image and media OkHttp clients; `AppContainer.pair()` probes with a temporary client before persisting. There is no separate Android session token. Keep `XmoApi` itself header-agnostic (plain JVM client) so tests stay simple. On 401, pairing shows the server error; the app does not silently re-pair.
- **Images:** thumbnails are built with `thumbnailUrl(baseUrl, video)`; Coil 3 uses `coil-network-okhttp` and the container's authenticated `imageClient`.
- **Versioning:** the agent owns the Android version — pick and apply bumps yourself, do not ask the user. `versionCode` in `app/build.gradle.kts` increases by 1 for every change to the app (never reuse or skip a code; the server rejects duplicate codes) and `versionName` follows semver (patch for fixes, minor for features, major for breaking pairing/API compatibility). Bump both together in the same change; `publish:android` and the updater read them from that file.
- **Uploads:** `XmoApi.uploadVideo(fileName, body, onProgress)` POSTs a raw body to `/api/library/uploads?fileName=...` and decodes `UploadResultDto` (`fileName`, `sizeBytes`, `outcome` in `pending`/`added`/`relinked`/`duplicate`, `pendingId`, `videoId`, `jobId`). The screen opens the system document picker (`OpenMultipleDocuments`, `video/*` + `application/octet-stream`) and streams each content URI through `ContentUriRequestBody` (no temp copy) wrapped in OkHttp `ProgressRequestBody` for progress. `AppContainer`'s `apiClient` keeps `writeTimeout(0)` so large uploads do not time out. Keep `ContentUriRequestBody` in `ui/upload/` so `XmoApi` stays plain JVM-testable.
- **Update flow:** `AppViewModel` checks `GET /api/android/releases/latest` on startup and from Settings → About; a newer `versionCode` surfaces an `UpdateDialog`. `downloadUpdate()` downloads via `XmoApi.downloadRelease` (authenticated OkHttp, progress) into `cacheDir/updates/`, then opens the installer through `FileProvider` (`${applicationId}.fileprovider`, `res/xml/file_paths.xml`) and `REQUEST_INSTALL_PACKAGES`. If unknown-sources permission is missing it opens the system settings screen and keeps the downloaded APK for the retry. Update `build.gradle.kts` `versionCode`/`versionName` and publish with webapp's `npm run publish:android` (API key required). Production Android releases must always be the prod-signed release APK: bump `versionCode`/`versionName` and build `.\gradlew.bat assembleRelease` (`app/build/outputs/apk/release/app-release.apk`, signed with the untracked `keystore.properties` / `release-keystore.jks`). Never publish `app-debug.apk` to prod — debug signing produces `INSTALL_FAILED_UPDATE_INCOMPATIBLE` against the installed release build. Publish through the prod webapp's **Settings → Android app releases** upload or the CLI against the root `.env` (`PROD_XMO`, `PROD_API_KEY`), passing `--apk ..\androidapp\app\build\outputs\apk\release\app-release.apk`; see root `AGENTS.md`. APKs must be signed with the same key as the installed app to update in place.
- **Edge-to-edge:** `MainActivity` calls `enableEdgeToEdge` with dark system bars and `AppRoot`'s `Scaffold` supplies insets through `innerPadding`. Do not add hard-coded status-bar padding; pairing uses `systemBarsPadding()` + `imePadding()`.
- **Fonts:** `res/font/bricolage_grotesque.ttf` and `jetbrains_mono.ttf` are variable fonts; `Theme.kt` declares weights via `FontVariation.Settings` (requires the file-level `ExperimentalTextApi` opt-in). Keep license texts in `licenses/` if the font files are updated.
- **Generated/runtime files:** do not commit `local.properties`, `keystore.properties`, `*.jks`, `build/`, `app/build/`, `.gradle/`, `.kotlin/`, or `screenshots/` (all covered by `androidapp/.gitignore` or the root `.gitignore`).

## Testing checklist

Before finishing a change:

1. `.\gradlew.bat testDebugUnitTest` — pure tests must pass.
2. `.\gradlew.bat lintDebug` — check for new warnings/errors.
3. `.\gradlew.bat assembleDebug` — builds the APK.
4. If the change touches pairing, navigation, playback, or server calls, run the app on an emulator/device against a local webapp (see README) and verify: pair with `http://10.0.2.2:8420` using the account password or an API key, Deck loads stats, Library search/filter works, a video opens and plays (direct or HLS), progress/star/rating updates appear in the webapp. Publish a higher `versionCode` APK to the webapp and verify the update dialog downloads and opens the installer.
5. If you change the webapp API shape, update the Android DTOs and `XmoApiTest` fixtures in the same change, and report that both apps need to be deployed together when fields are not backwards-compatible.
