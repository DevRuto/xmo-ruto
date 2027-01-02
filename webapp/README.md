# xmo-ruto

A self-hosted video library: point it at folders of videos and browse, search, tag and stream them from a fast, dark-first web UI. It is a clean-room remake of [Stash](https://github.com/stashapp/stash)'s core loop — index, curate, play — on a much smaller modern stack (Node + TypeScript, SQLite, React).

## Features

- **Replay-deck identity** — a warm graphite UI with amber signal colour and mint accents, set in Bricolage Grotesque (display) and JetBrains Mono (timestamps, stats, labels).
- **Start page & rail** — the home screen has an "On deck" hero for the video you paused, then numbered rows for Up next, Random (Reshuffle), Fresh from the scanner, Starred and Shelves (fanned folder stacks). The collapsible rail toggles between expanded and icons-only and includes a folder tree (library roots plus expandable subfolders, each with its video count), saved-filter tree and library totals.
- **Scan** — recursive folder scanning with incremental rescans, move/rename detection via content hash, missing-file tracking, `.xmoignore` support, extra ignore patterns in Settings, and always-on partial-file ignoring (`*.part`, `*.part.*`, `*.tmp*`, `*.partial*`, `*.crdownload`, `*.filepart`, `*.aria2`, `*.!qB`, `*.bc!`, `*.xltd`, …) in both the scanner and the folder watcher.
- **Upload videos** — the **Upload** button on the Library page (and the Android app) streams video files to `POST /api/library/uploads`. Uploads land in the managed **Uploads** library folder (`<dataDir>/uploads`, auto-added as a library root) and follow the same pipeline as scanned files: unique names avoid overwrites, identical content is deduplicated/relinked, and new files either wait on **Review** or are imported automatically according to the review setting.
- **Misaka local storage** — with `XMO_MISAKA_DIR` set (prod mounts host `/home/apps/media/private` at `/media/misaka`), a **Misaka** library folder is registered automatically as a managed destination. In production `/media/library` is the Backblaze B2 mount and `/media/misaka` is local storage on the server. **Move to Misaka** on a video or creator queues a background job (`move-misaka`) that streams present files from their current library folder (for example the B2 mount) to the same relative path under Misaka, verifies size and quick hash, updates `files.path` so playback URLs, thumbnails and sprites stay unchanged, and only then deletes the source file. Moved videos show a **Misaka** indicator on the web and Android apps. The **Misaka** page (`/misaka`) shows live move progress, per-file status, recent jobs, and safety checks (removes temp files, hash-verifies copies, completes/rolls back interrupted moves after restart, removes leftover B2 copies, and flags missing/corrupt files).
- **Filename mapping & review queue** — regex rules with named capture groups map filename parts to the video title, studio code and performers (auto-created as creators). Newly discovered files wait on the **Review** page (`/review`) with their mapped metadata for accept/edit/ignore before they join the library; auto-import and the mapping rules are configurable in Settings.
- **Play in the browser** — direct range streaming for browser-friendly MP4/WebM; on-demand HLS remux (`-c copy`, no re-encode) for Matroska; transcode fallback for other codecs. Embedded text subtitle tracks (ASS/SSA, SRT, WebVTT, …) are offered in a **Subtitles** menu in the player: the server converts the selected track to WebVTT on demand and the cues render as outlined floating text without closed-caption boxes; bitmap tracks (PGS/VobSub) are listed as not supported in the browser. Resume position, play count, markers, keyboard shortcuts, picture-in-picture, fullscreen.
- **Thumbnails and scrub previews** — WebP posters plus ffmpeg sprite-sheet previews: hover-scrub cards and see frame previews while hovering or dragging the player timeline. Cards show a mono duration stamp, circular selection pick, amber star, resume bar and caption underneath (title, author, resolution/fps, duration).
- **Trash and restore** — deleting a video only flags it for deletion (`deleted_at`) and hides it from the catalog; its files stay where they are. The **Trash** page (`/trash`) lists flagged videos with their paths; restore clears the flag, and Delete forever removes the source files and the catalog record.
- **Blur previews** — one-click privacy mode that blurs every thumbnail and scrub preview until hovered; persisted in the browser.
- **Tags, creators, collections, markers** — full CRUD, bulk edits from the library, tag rename/merge, drag-and-drop or button-based collection ordering.
- **Filters and saved filters** — FTS5 search, tags include-all / include-any / exclude, creators, collections, folder, rating, duration, resolution, recorded date, watch state (played / unplayed / in progress), markers. Filters live in the URL on `/library` and can be saved as smart collections; the Shuffle button orders the grid randomly and reshuffles on each press.
- **Background jobs** — scan, thumbnail/scrub rebuilds and cache cleanup with live progress over SSE, a top progress bar and a job history.
- **Locked deck & API keys** — the app boots with the default account `admin` / `ruto` (username/password, scrypt hashes, 30-day HTTP-only session cookie) and gates the web UI and API; override or change it in Settings → Account / `XMO_AUTH_USER` + `XMO_AUTH_PASSWORD`. Weak HTTP-friendly auth also accepts Basic auth. API keys (`xmo_…`) in Settings let scripts and external services call the full API with `Authorization: Bearer <key>` or `X-API-Key`.
- **Android companion releases** — upload an APK in Settings (or run `npm run publish:android` with an API key) to publish it to `/api/android/releases`; the Android app checks `/api/android/releases/latest`, downloads the APK and offers to install the update.
- **Low-friction deployment** — one Node process serves the API and built UI; a multi-stage Docker image bundles ffmpeg.

## Quick start

Prerequisites: Node.js >= 26, npm, and `ffmpeg`/`ffprobe` on `PATH` (or set `XMO_FFMPEG_PATH` / `XMO_FFPROBE_PATH`).

```powershell
npm install
npm run build
npm start
# open http://127.0.0.1:8420
```

1. Sign in with the default account **admin / ruto** (change it in Settings → Account, or set `XMO_AUTH_USER`/`XMO_AUTH_PASSWORD` before first start). The deck and API are locked behind that account; if the database has no users and the seed is skipped, the setup screen creates the first account.
2. Open **Settings → Library folders**, add the absolute path of a folder containing videos (for the bundled samples: `E:\Projects\xmo-ruto\webapp\videos`) and press **Scan all**.
2. Open **Review** (`/review`) to accept, edit or ignore newly discovered files and their filename-mapped title, studio code and performers. Accepted files join the library and are probed and previewed automatically.
3. The start page (`http://127.0.0.1:8420/`, "Your deck.") shows the On deck hero plus Up next, Random, Fresh from the scanner, Starred and Shelves sections. Use **Library** (`/library`) for the full filterable grid: click a card to play, edit metadata on the video page, or use **Select** / the card's circular pick + the bulk bar to tag several videos at once.

## Auth, API keys and Android releases

- **Account**: an empty database seeds the default owner account **`admin` / `ruto`** (override with `XMO_AUTH_USER`/`XMO_AUTH_PASSWORD`; change the password in Settings → Account). Sessions use an HTTP-only `xmo_session` cookie (30 days); `Authorization: Basic base64(user:pass)` also works on any API route, and is cached briefly server-side so media playback stays fast. If the users table is empty (setup mode), the web UI shows a first-run setup screen.
- **API keys**: Settings → API keys creates `xmo_…` keys (plaintext shown once; only a SHA-256 hash is stored). Send `Authorization: Bearer <key>` or `X-API-Key: <key>`. Keys can call every library/action endpoint and publish Android releases, but cannot manage keys or change the account password.
- **Publishing an Android APK**: build the APK (`cd androidapp && .\gradlew.bat assembleDebug`), create an API key in Settings, then either upload the `.apk` under Settings → Android app releases or run:

```powershell
$env:XMO_API_KEY = "xmo_..."
npm run publish:android
# or: npm run publish:android -- --apk ..\androidapp\app\build\outputs\apk\debug\app-debug.apk --version-code 2 --version-name 0.2.0 --notes "What changed"
```

`versionCode` and `versionName` default to the values in `androidapp/app/build.gradle.kts`. Published APKs are stored in `<dataDir>/android-releases/` (metadata and SHA-256 in SQLite) and served from `GET /api/android/releases/:id/download`. The Android app compares `/api/android/releases/latest` `versionCode` against its own `BuildConfig.VERSION_CODE` and offers an in-app download + install prompt.
- **Threat model**: this is intentionally simple single-user LAN auth over plain HTTP (no TLS, no roles, no rate limiting). Put a TLS reverse proxy in front if the server is reachable beyond a trusted network.

### Development

```powershell
npm install
npm run dev   # API on http://127.0.0.1:8420 + Vite on http://127.0.0.1:5173 (proxies /api)
```

Open the Vite URL (`http://127.0.0.1:5173`) during development. `npm run dev:server` and `npm run dev:web` run the two halves separately.

To point the Vite dev server's `/api` proxy at production instead of the local API (no local server needed):

```powershell
$env:XMO_API_PROXY = "https://xmo.ruto.sh"
npm run dev:web
```

This uses your prod session/API credentials from the browser and can mutate prod data; clear the env var to return to the local API.

## Docker

A `Dockerfile` and `docker-compose.yml` are included. The compose file mounts `./videos` read-only at `/media/videos` and keeps state in a named `xmo-data` volume; the image bundles ffmpeg, runs as the non-root `node` user and exposes a healthcheck.

```powershell
docker compose up --build -d
# open http://127.0.0.1:8420
```

Edit `docker-compose.yml` to mount your real media folders read-only, for example `- /mnt/media:/media/library:ro`, then add `/media/library` as a library folder in the UI. If your media is not world-readable, set `user: "UID:GID"` in the compose file. All state lives under `/data`: SQLite database, thumbnails, scrub sprites, HLS cache and temp files.

## Configuration

| Env | Default | Description |
| --- | --- | --- |
| `XMO_DATA_DIR` | `<repo>/data` | SQLite DB, thumbnails, scrub sprites, HLS cache, temp files. Docker sets `/data`. |
| `XMO_PORT` | `8420` | HTTP port |
| `XMO_HOST` | `127.0.0.1` | Bind address. Docker sets `0.0.0.0`. |
| `XMO_MISAKA_DIR` | unset | Absolute path of the local **Misaka** storage folder (write access required). When set, the server registers it as the managed `Misaka` library root (scanning disabled) and enables **Move to Misaka** on videos and creators. Prod Docker sets `/media/misaka` mounted from `/home/apps/media/private`. |
| `XMO_WEB_DIR` | `<repo>/apps/web/dist` | Built UI served by the API server |
| `XMO_FFMPEG_PATH` / `XMO_FFPROBE_PATH` | `ffmpeg` / `ffprobe` | Binaries to use |
| `XMO_AUTH_USER` / `XMO_AUTH_PASSWORD` | `admin` / `ruto` | Bootstrap owner account used only when the database has no users yet. Change the password in Settings → Account after first start. |
| `XMO_JOB_CONCURRENCY` | `2` | Maximum number of background jobs running at once (different job types only; same-type jobs queue behind each other unless overridden below) |
| `XMO_MISAKA_CONCURRENCY` | `5` | Maximum number of concurrent `move-misaka` jobs (raises the overall job concurrency cap when higher than `XMO_JOB_CONCURRENCY`) |
| `XMO_DEBUG` | unset | Verbose server logs |

Library folders are added in the UI and stored in the database. Media files are never moved, renamed or written to. Exclude paths with a `.xmoignore` file at a library folder root (glob patterns, one per line) or with **Settings → Extra ignore patterns** (applies globally to scanning and the folder watcher). Files and folders that look like in-progress captures or downloads (`*.part`, `*.tmp*`, `*.partial*`, `*.crdownload`, `*.filepart`, `*.aria2`, `*.!qB`, `*.bc!`, `*.xltd`, …) are always ignored so partial files are never indexed; a file is picked up once it is renamed to its final name.

## How it works

```
Browser (React 19 + TanStack Router/Query + Tailwind + hls.js)
        │  REST /api + SSE /api/events
        ▼
Hono server (single Node process, serves built UI)
   ├─ API routes ── validation (zod) ── repositories
   ├─ Jobs queue (scan, thumbs-backfill, sprites-backfill, clean) ── SSE progress
   ├─ Scanner: walk → ffprobe → quick hash (SHA-1 of head/tail/size) → pHash (DCT)
   │           → poster WebP + 160×90 scrub tiles tiled 10×10 per WebP sheet
   ├─ Playback: direct Range streaming  |  on-demand ffmpeg HLS (remux/transcode, LRU cache)
   └─ SQLite (node:sqlite, WAL, FTS5) in data/app.db
Media folders (read-only) ── only read, never modified
```

- **Moves/renames** keep metadata: an unseen file is marked missing, and a new file with the same quick hash is relinked to the existing video. Identical duplicate files are attached as secondary files.
- **Playback strategy**: MP4/MOV/WebM with H.264/VP8/VP9/AV1 video and AAC/MP3/Opus/Vorbis audio is streamed directly with HTTP Range support. Everything else (e.g. Matroska) is served as HLS: H.264 + AAC/MP3 sources are remuxed with stream copy; other codecs are transcoded to H.264/AAC. HLS output is cached in `data/cache/hls/<videoId>-<hash>-<mode>/` and evicted oldest-first once the cache budget (Settings, default 2048 MB) is exceeded.
- **Scrub previews** are real frames: ffmpeg samples at a duration-dependent interval (~150 frames per video; 2 s for the 5-minute sample replays) into 10×10 sheets of 160×90 tiles. The player timeline and grid cards use the same sprite metadata.
- **Derived artifacts** (thumbnails, sprites, HLS cache) are keyed by file id + content hash, so changed files regenerate automatically and stale caches are pruned.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `/` | Focus library search |
| `Space` / `K` | Play / pause |
| `J` / `L` | Seek -10 s / +10 s |
| `←` / `→` | Seek -5 s / +5 s |
| `F` | Fullscreen |
| `M` | Mute |

## HTTP API (summary)

All endpoints are JSON under `/api`; errors are `{ "error": "message" }`. Every endpoint except `GET /api/health`, `GET /api/auth/status`, `POST /api/auth/setup`, `POST /api/auth/login` and `POST /api/auth/logout` requires authentication: a session cookie, HTTP Basic, `Authorization: Bearer <api-key>` or `X-API-Key: <api-key>`.

| Area | Endpoints |
| --- | --- |
| Auth | `GET /api/auth/status`, `POST /api/auth/setup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/password` |
| API keys | `GET /api/keys`, `POST /api/keys` (`{name}`), `DELETE /api/keys/:id` |
| System | `GET /api/health`, `GET /api/stats` (library totals + per-folder counts and previews), `GET/PATCH /api/settings`, `GET /api/jobs`, `GET /api/jobs/:id`, `POST /api/jobs/:id/cancel`, `GET /api/events` (SSE) |
| Library | `GET/POST /api/library/roots`, `GET /api/library/folders` (root + subfolder tree with video counts), `PATCH/DELETE /api/library/roots/:id`, `POST /api/library/scan`, `POST /api/library/maintenance` (`thumbs`\|`sprites`\|`clean`) |
| Review | `GET /api/pending` (`?includeIgnored=1`), `PATCH /api/pending/:id`, `POST /api/pending/:id/accept`, `POST /api/pending/:id/ignore`, `POST /api/pending/:id/restore`, `POST /api/pending/accept-all` (`onlyMatched`), `POST /api/pending/ignore-all`, `POST /api/pending/reparse` |
| Videos | `GET /api/videos` (filters as query params), `GET/PATCH /api/videos/:id`, `DELETE /api/videos/:id` (queues `trash-video` job to flag for deletion), `POST /api/videos/bulk`, `POST /api/videos/:id/progress`, `POST /api/videos/:id/played`, `POST /api/videos/:id/reparse`, `POST /api/videos/:id/move-to-misaka`, `GET /api/videos/:id/similar`, `GET /api/videos/:id/playback` |
| Misaka | `GET /api/misaka/status`, `GET /api/misaka/overview`, `POST /api/misaka/check`, `POST /api/videos/:id/move-to-misaka`, `POST /api/creators/:id/move-to-misaka` |
| Trash | `GET /api/trash`, `POST /api/trash/:id/restore`, `DELETE /api/trash/:id` (queues `delete-video` job: delete forever) |
| Markers | `POST /api/videos/:id/markers`, `PATCH/DELETE /api/markers/:id` |
| Tags | `GET/POST /api/tags`, `PATCH /api/tags/:id` (fields or `mergeIntoId`), `DELETE /api/tags/:id` |
| Creators | `GET/POST /api/creators`, `PATCH /api/creators/:id`, `DELETE /api/creators/:id` (queues `delete-creator` job: creator + portrait only), `POST /api/creators/:id/delete-videos` (queues `delete-creator` job: permanently deletes the creator, their videos/files and trashed entries) |
| Collections | `GET/POST /api/collections`, `GET/PATCH/DELETE /api/collections/:id`, `POST /api/collections/:id/videos`, `DELETE /api/collections/:id/videos/:videoId`, `PATCH /api/collections/:id/order` |
| Saved filters | `GET/POST /api/saved-filters`, `PATCH/DELETE /api/saved-filters/:id` |
| Media | `GET /api/media/thumbs/:videoId`, `GET /api/media/sprites/:videoId/:sheet`, `GET /api/media/files/:fileId/stream` (Range), `GET /api/media/videos/:videoId/hls/index.m3u8`, `GET /api/media/videos/:videoId/hls/seg-00000.ts` |
| Android releases | `GET /api/android/releases`, `GET /api/android/releases/latest`, `POST /api/android/releases` (multipart `apk` + `versionCode` + `versionName` + optional `notes`), `GET/HEAD /api/android/releases/:id/download`, `DELETE /api/android/releases/:id` |

Filter query params (see `packages/shared/src/filter.ts`): `q`, `tagsAll`, `tagsAny`, `tagsExclude`, `creators`, `collections` (comma-separated ids), `rootId` (folder id), `folder` (relative subfolder path within `rootId`, `/`-separated), `ratingMin`, `ratingMax`, `favorite`, `played`, `inProgress` (resume position > 1 s), `hasMarkers`, `minDurationMs`, `maxDurationMs`, `minHeight`, `recordedFrom`, `recordedTo`, `addedFrom`, `addedTo`, `sort` (`added`, `recorded`, `lastPlayed`, `title`, `duration`, `rating`, `plays`, `random`), `order` (`asc`/`desc`), `limit`, `offset`.

## Testing

```powershell
npm test            # shared unit tests + server unit/integration tests
npm run typecheck   # tsc --noEmit across all workspaces
npm run lint        # Biome (lint + format check)
npm run e2e         # browser smoke against a running server (uses installed Edge/Chrome)
```

- `apps/server/test/api.test.ts` spins up the real app against a temp data dir and synthetic clips generated with ffmpeg; it covers scanning, metadata, thumbnails, sprite sheets, HLS playlist/segments, Range streaming, move/relink/missing handling, tags, search, filters, markers, progress, bulk edits, tag merge, creators, collections, saved filters, maintenance jobs, deletion, filename mapping and the pending review queue. `auth.test.ts` covers first-run setup, cookie sessions, password change, API keys and Android release upload/download/delete.
- `apps/server/test/unit.test.ts` covers the perceptual hash, ffprobe parsing and playback strategy selection.
- `packages/shared/test` covers filename parsing, filter encoding/decoding and filename mapping rule evaluation.
- `e2e/smoke.mjs` drives the UI with headless Edge/Chrome via `playwright-core` (set `XMO_BASE_URL` to target another instance; it logs in with the default `admin` / `ruto` account — override with `XMO_E2E_USER`/`XMO_E2E_PASSWORD` for an existing instance; screenshots go to `e2e/screenshots/`, git-ignored).

## Project layout

```
apps/server     Hono API, SQLite schema/repos, auth/API keys, Android release store, scanner, ffmpeg pipeline, jobs, tests
apps/web        React SPA (login/setup gate, home rows, library grid + filters, review queue, player, tags/creators/collections, settings incl. account/API keys/Android releases)
packages/shared Zod schemas, DTO types, filter encoding, filename parser, filename mapping engine, sprite math
scripts         publish-android.mjs (upload an APK to a running server with an API key)
e2e             browser smoke script (playwright-core)
videos/         sample replay clips (git-ignored) — handy acceptance data
data/           runtime state (git-ignored)
PLAN.md         design plan and implementation status
```

## Not implemented yet

Tracked in `PLAN.md` (P4/P5 leftovers): hover preview video clips, stats dashboard, play queue, metadata export/import and `.nfo` sidecars, Stash DB/API import, multi-arch Docker verification, backup/restore helper, and a large-library performance pass. Auth (single-account password gate + API keys) and Android release publishing/auto-update are implemented.
