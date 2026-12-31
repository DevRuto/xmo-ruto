# xmo-ruto

A self-hosted video library: point it at folders of videos and browse, search, tag and stream them from a fast, dark-first web UI. It is a clean-room remake of [Stash](https://github.com/stashapp/stash)'s core loop — index, curate, play — on a much smaller modern stack (Node + TypeScript, SQLite, React).

## Features

- **Replay-deck identity** — a warm graphite UI with amber signal colour and mint accents, set in Bricolage Grotesque (display) and JetBrains Mono (timestamps, stats, labels).
- **Start page & rail** — the home screen has an "On deck" hero for the video you paused, then numbered rows for Up next, Random (Reshuffle), Fresh from the scanner, Starred and Shelves (fanned folder stacks). The collapsible rail toggles between expanded and icons-only and includes a folder tree, saved-filter tree and library totals.
- **Scan** — recursive folder scanning with incremental rescans, move/rename detection via content hash, missing-file tracking, `.xmoignore` support, extra ignore patterns in Settings, and always-on partial-file ignoring (`*.part`, `*.part.*`, `*.tmp*`, `*.partial*`, `*.crdownload`, `*.filepart`, `*.aria2`, `*.!qB`, `*.bc!`, `*.xltd`, …) in both the scanner and the folder watcher.
- **Filename mapping & review queue** — regex rules with named capture groups map filename parts to the video title, studio code and performers (auto-created as creators). Newly discovered files wait on the **Review** page (`/review`) with their mapped metadata for accept/edit/ignore before they join the library; auto-import and the mapping rules are configurable in Settings.
- **Play in the browser** — direct range streaming for browser-friendly MP4/WebM; on-demand HLS remux (`-c copy`, no re-encode) for Matroska; transcode fallback for other codecs. Resume position, play count, markers, keyboard shortcuts, picture-in-picture, fullscreen.
- **Thumbnails and scrub previews** — WebP posters plus ffmpeg sprite-sheet previews: hover-scrub cards and see frame previews while hovering or dragging the player timeline. Cards show a mono duration stamp, circular selection pick, amber star, resume bar and caption underneath (title, author, resolution/fps, duration).
- **Blur previews** — one-click privacy mode that blurs every thumbnail and scrub preview until hovered; persisted in the browser.
- **Tags, creators, collections, markers** — full CRUD, bulk edits from the library, tag rename/merge, drag-and-drop or button-based collection ordering.
- **Filters and saved filters** — FTS5 search, tags include-all / include-any / exclude, creators, collections, folder, rating, duration, resolution, recorded date, watch state (played / unplayed / in progress), markers. Filters live in the URL on `/library` and can be saved as smart collections.
- **Background jobs** — scan, thumbnail/scrub rebuilds and cache cleanup with live progress over SSE, a top progress bar and a job history.
- **Low-friction deployment** — one Node process serves the API and built UI; a multi-stage Docker image bundles ffmpeg.

## Quick start

Prerequisites: Node.js >= 26, npm, and `ffmpeg`/`ffprobe` on `PATH` (or set `XMO_FFMPEG_PATH` / `XMO_FFPROBE_PATH`).

```powershell
npm install
npm run build
npm start
# open http://127.0.0.1:8420
```

1. Open **Settings → Library folders**, add the absolute path of a folder containing videos (for the bundled samples: `E:\Projects\xmo-ruto\webapp\videos`) and press **Scan all**.
2. Open **Review** (`/review`) to accept, edit or ignore newly discovered files and their filename-mapped title, studio code and performers. Accepted files join the library and are probed and previewed automatically.
3. The start page (`http://127.0.0.1:8420/`, "Your deck.") shows the On deck hero plus Up next, Random, Fresh from the scanner, Starred and Shelves sections. Use **Library** (`/library`) for the full filterable grid: click a card to play, edit metadata on the video page, or use **Select** / the card's circular pick + the bulk bar to tag several videos at once.

### Development

```powershell
npm install
npm run dev   # API on http://127.0.0.1:8420 + Vite on http://127.0.0.1:5173 (proxies /api)
```

Open the Vite URL (`http://127.0.0.1:5173`) during development. `npm run dev:server` and `npm run dev:web` run the two halves separately.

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
| `XMO_WEB_DIR` | `<repo>/apps/web/dist` | Built UI served by the API server |
| `XMO_FFMPEG_PATH` / `XMO_FFPROBE_PATH` | `ffmpeg` / `ffprobe` | Binaries to use |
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

All endpoints are JSON under `/api`; errors are `{ "error": "message" }`.

| Area | Endpoints |
| --- | --- |
| System | `GET /api/health`, `GET /api/stats` (library totals + per-folder counts and previews), `GET/PATCH /api/settings`, `GET /api/jobs`, `GET /api/jobs/:id`, `POST /api/jobs/:id/cancel`, `GET /api/events` (SSE) |
| Library | `GET/POST /api/library/roots`, `PATCH/DELETE /api/library/roots/:id`, `POST /api/library/scan`, `POST /api/library/maintenance` (`thumbs`\|`sprites`\|`clean`) |
| Review | `GET /api/pending` (`?includeIgnored=1`), `PATCH /api/pending/:id`, `POST /api/pending/:id/accept`, `POST /api/pending/:id/ignore`, `POST /api/pending/:id/restore`, `POST /api/pending/accept-all` (`onlyMatched`), `POST /api/pending/ignore-all`, `POST /api/pending/reparse` |
| Videos | `GET /api/videos` (filters as query params), `GET/PATCH/DELETE /api/videos/:id`, `POST /api/videos/bulk`, `POST /api/videos/:id/progress`, `POST /api/videos/:id/played`, `POST /api/videos/:id/reparse`, `GET /api/videos/:id/similar`, `GET /api/videos/:id/playback` |
| Markers | `POST /api/videos/:id/markers`, `PATCH/DELETE /api/markers/:id` |
| Tags | `GET/POST /api/tags`, `PATCH /api/tags/:id` (fields or `mergeIntoId`), `DELETE /api/tags/:id` |
| Creators | `GET/POST /api/creators`, `PATCH/DELETE /api/creators/:id` |
| Collections | `GET/POST /api/collections`, `GET/PATCH/DELETE /api/collections/:id`, `POST /api/collections/:id/videos`, `DELETE /api/collections/:id/videos/:videoId`, `PATCH /api/collections/:id/order` |
| Saved filters | `GET/POST /api/saved-filters`, `PATCH/DELETE /api/saved-filters/:id` |
| Media | `GET /api/media/thumbs/:videoId`, `GET /api/media/sprites/:videoId/:sheet`, `GET /api/media/files/:fileId/stream` (Range), `GET /api/media/videos/:videoId/hls/index.m3u8`, `GET /api/media/videos/:videoId/hls/seg-00000.ts` |

Filter query params (see `packages/shared/src/filter.ts`): `q`, `tagsAll`, `tagsAny`, `tagsExclude`, `creators`, `collections` (comma-separated ids), `rootId` (folder id), `ratingMin`, `ratingMax`, `favorite`, `played`, `inProgress` (resume position > 1 s), `hasMarkers`, `minDurationMs`, `maxDurationMs`, `minHeight`, `recordedFrom`, `recordedTo`, `addedFrom`, `addedTo`, `sort` (`added`, `recorded`, `lastPlayed`, `title`, `duration`, `rating`, `plays`, `random`), `order` (`asc`/`desc`), `limit`, `offset`.

## Testing

```powershell
npm test            # shared unit tests + server unit/integration tests
npm run typecheck   # tsc --noEmit across all workspaces
npm run lint        # Biome (lint + format check)
npm run e2e         # browser smoke against a running server (uses installed Edge/Chrome)
```

- `apps/server/test/api.test.ts` spins up the real app against a temp data dir and synthetic clips generated with ffmpeg; it covers scanning, metadata, thumbnails, sprite sheets, HLS playlist/segments, Range streaming, move/relink/missing handling, tags, search, filters, markers, progress, bulk edits, tag merge, creators, collections, saved filters, maintenance jobs, deletion, filename mapping and the pending review queue.
- `apps/server/test/unit.test.ts` covers the perceptual hash, ffprobe parsing and playback strategy selection.
- `packages/shared/test` covers filename parsing, filter encoding/decoding and filename mapping rule evaluation.
- `e2e/smoke.mjs` drives the UI with headless Edge/Chrome via `playwright-core` (set `XMO_BASE_URL` to target another instance; screenshots go to `e2e/screenshots/`, git-ignored).

## Project layout

```
apps/server     Hono API, SQLite schema/repos, scanner, ffmpeg pipeline, jobs, tests
apps/web        React SPA (home rows, library grid + filters, review queue, player, tags/creators/collections, settings)
packages/shared Zod schemas, DTO types, filter encoding, filename parser, filename mapping engine, sprite math
e2e             browser smoke script (playwright-core)
videos/         sample replay clips (git-ignored) — handy acceptance data
data/           runtime state (git-ignored)
PLAN.md         design plan and implementation status
```

## Not implemented yet

Tracked in `PLAN.md` (P4/P5 leftovers): hover preview video clips, stats dashboard, play queue, metadata export/import and `.nfo` sidecars, optional password auth, Stash DB/API import, multi-arch Docker verification, and a large-library performance pass.
