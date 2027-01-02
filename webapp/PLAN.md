# xmo-ruto — Stash Remake Plan

Greenfield self-hosted media library ("remake of Stash") built in `E:\Projects\xmo-ruto\webapp`.
`E:\Projects\stash` is treated as a product/UX reference (and source of good ideas), not as code to port.

### Confirmed direction (from feedback)

- **Docker is the eventual deployment target.** Architecture is container-ready from P0: env-driven config, no host-path assumptions, all state under one data dir, no writes to media dirs. A working image + compose file ships in P2; multi-arch/hardening in P5.
- **Thumbnails and scrub previews are core, not extras.** Poster thumbnails in P1; sprite-sheet scrub previews (timeline hover + card hover scrubbing) in P2. Optional hover preview clips in P4.
- **Tags and filters are core, not extras.** Tag/creator/collection schema exists from the first migration; the full tag + filter-builder + saved-filters experience is P3.

---

## 1. What I believe the intent is

**Build the core loop of Stash — point at folders of videos, index them, enrich with metadata, then browse / search / stream them in a polished self-hosted web UI — from scratch, with a modern and much smaller stack, focused on a personal general-purpose video library instead of Stash's full NSFW catalog.**

Evidence and reasoning:

- The example library is 4 OBS-style screen/game replays (`Replay YYYY-MM-DD HH-MM-SS.mkv`). That is generic personal media, not performer/studio/scene content.
- The workspace is empty apart from `videos/`, so this is a greenfield build with those files as seed + acceptance-test data.
- "Remake" (not "contribute to" / "fix") suggests wanting a clean-room codebase: drop Stash's heavy GraphQL schema + codegen, Apollo, plugin/scraper ecosystem, stash-box integration, and CGO SQLite build pain; keep the product value.
- "Plan out" + "let me know what you believe the intent to be" means the plan should be reviewable before code starts, with explicit assumptions I am making.

### In scope (v1)

- Library roots (folders), incremental scan, move/rename detection, missing-file handling.
- Automatic metadata: ffprobe (duration, resolution, fps, codecs, bitrate, size, container), filename parsing (`Replay 2026-12-04 23-39-56` -> title + recordedAt), quick content hash.
- Thumbnails, timeline preview sprites / hover previews, browser playback (MKV must work), resume position, play count.
- Tags, creators, collections (playlists), ratings, favorites, markers (timestamped highlights), full-text search, saved filters ("smart collections").
- Single-user, local-first, self-hosted web app with dark-first UI, keyboard shortcuts, bulk edit.
- Deployment: `npm start` (single process serving API + built UI) and a Docker image.

### Out of scope (v1) / deferred

- Stash's performer/studio/stash-box/scraper/plugin ecosystems; YAML community scrapers; GraphQL API.
- Images, galleries, zip galleries, groups/movies, DLNA, multi-user roles, transcoding ladders.
- NSFW-specific metadata concepts. The data model is SFW-neutral (`creator`, not `performer`).
- Scraping the internet. Later: sidecar `.json`/`.nfo` import, a generic provider interface, optional Stash-compatible scraper support only if asked.

### Sample media vs. the design (why the examples matter)

All 4 files: Matroska, H.264 1280x720 @ 60 fps, AAC stereo, ~296–299 s, ~5.5 Mbps, 169–203 MB, no embedded title/creation tags, only `ENCODER=Lavf62.12.102`.

Implications:

1. Metadata must come from filename + ffprobe, not container tags.
2. Browsers do not natively play Matroska, so a server-side remux/playback path is a Phase 2 requirement, not an afterthought.
3. All sources are H.264/AAC, so `ffmpeg -c copy` remux to HLS/fMP4 is fast and CPU-cheap; a transcode fallback is only needed for other codecs (HEVC, etc.).
4. Filename parser is a real feature: derive `title = "Replay"`, `recordedAt = 2026-12-04 23:39:56`.
5. Add a tiny synthetic MP4 fixture for automated tests; use the 4 replays for E2E / manual acceptance.

---

## 2. Tech stack I want to use

Chosen for this machine and for one developer/agent iterating quickly: Node 26.13, npm 11, ffmpeg/ffprobe 9.0, and Docker are installed; Go, Rust, Python, and pnpm are not.

| Layer            | Choice                                                                                                                                                                                                               | Why                                                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language         | TypeScript, end to end (Node 26 + TS in web)                                                                                                                                                                         | One language, shared types, best iteration speed here.                                                                                                                                    |
| Runtime          | Node.js 26 LTS                                                                                                                                                                                                       | Installed. Has built-in SQLite and native TS support.                                                                                                                                     |
| Backend          | Hono + `@hono/node-server`                                                                                                                                                                                           | Tiny, fast, great TS; Hono RPC gives a typed client without codegen; SSE + streaming are trivial.                                                                                         |
| Validation       | Zod (shared package)                                                                                                                                                                                                 | One schema for request validation + frontend types.                                                                                                                                       |
| Database         | SQLite via built-in `node:sqlite` (WAL)                                                                                                                                                                              | Zero native deps/CGO. Sync API is a fit for catalog queries. Escape hatch: `better-sqlite3` if node:sqlite hits limits.                                                                   |
| Migrations       | Numbered `.sql` files + tiny migrator using `PRAGMA user_version`                                                                                                                                                    | Transparent, no ORM codegen. Raw SQL + thin typed repos; filters are custom SQL anyway.                                                                                                   |
| Search           | `LIKE` first, FTS5 virtual table when needed                                                                                                                                                                         | FTS5 ships with bundled SQLite; good enough for tens of thousands of videos.                                                                                                              |
| Media processing | System `ffmpeg` / `ffprobe` via `child_process` + concurrency queue                                                                                                                                                  | No native image libs. Thumbnails (WebP), scrub sprites, HLS remux/transcode, pHash frame extraction all use ffmpeg. Detect on startup; configurable path; clear setup message if missing. |
| Playback         | Direct Range streaming for browser-safe MP4/WebM; on-demand ffmpeg HLS (`-c copy` remux, transcode fallback) for MKV; `hls.js` on the client                                                                         | Handles Matroska + seeking + resume robustly. Segment cache in data dir with LRU eviction.                                                                                                |
| Jobs / progress  | In-process queue (`p-queue`-style limiter), persisted `jobs` table, SSE event stream                                                                                                                                 | Simpler than WebSockets; survives page reloads; no Redis/worker process.                                                                                                                  |
| Frontend         | React 19 + Vite + TypeScript                                                                                                                                                                                         | Largest ecosystem for grids, players, virtualized lists; Stash's UI is React, so UX patterns carry over.                                                                                  |
| Routing / data   | TanStack Router + TanStack Query                                                                                                                                                                                     | Type-safe routes; server-state caching; filters kept in URL (shareable/bookmarkable).                                                                                                     |
| UI               | Tailwind CSS v4 + shadcn/ui (Radix) + lucide-react                                                                                                                                                                   | Fast, consistent, dark-first, accessible; no bespoke CSS framework.                                                                                                                       |
| Grid / player    | `@tanstack/react-virtual`, `hls.js`, native `<video>`                                                                                                                                                                | Virtualized grids for large libraries; lightweight player layer.                                                                                                                          |
| File watching    | `chokidar`                                                                                                                                                                                                           | Cross-platform recursive watching (Windows-friendly); manual scan always works even if watching fails.                                                                                    |
| Tooling          | npm workspaces, Biome (lint+format), Vitest, Playwright                                                                                                                                                              | pnpm is not installed; Biome mirrors Stash's UI tooling; Playwright drives real scan/play flows on the sample videos.                                                                     |
| Packaging        | `npm run build` -> server serves `apps/web/dist`; multi-stage Dockerfile + compose (`node:26-slim` runtime + ffmpeg, volumes `/data` and read-only `/media`, healthcheck); optional Node SEA single executable later | Docker is the target deployment; single URL, single process, one writable volume.                                                                                                         |

### Alternatives considered and rejected

- **Keep Go (Stash's stack)**: fastest runtime, but Go is not installed here, it is the codebase being remade, and it forces a separate language for UI work.
- **Rust (axum / Tauri)**: not installed, slower to iterate; strong candidate only if a native desktop app becomes the goal.
- **.NET**: installed, but weaker fit for ffmpeg/streaming/web UI ecosystem and less comfortable here.
- **GraphQL + codegen**: the main source of Stash's accidental complexity; typed Hono RPC + TanStack Query covers the need with far less machinery.
- **Postgres/Redis/Elasticsearch**: absurd for a single-user local catalog; SQLite + in-process jobs is the right scale.
- **ORM (Drizzle/Prisma)**: nice-sounding, but adds codegen and migration ceremony over a schema that is mostly hand-written join/filter SQL. Thin repos over `node:sqlite` are simpler; can adopt Kysely for dynamic filters if needed.

---

## 3. Architecture

### Repository layout (npm workspaces)

```
xmo-ruto/
├── apps/
│   ├── server/
│   │   └── src/
│   │       ├── index.ts            # bootstrap, config, migrations, watchers
│   │       ├── app.ts              # Hono app: /api + static web
│   │       ├── config.ts           # data dir, port, ffmpeg paths
│   │       ├── db/                 # node:sqlite wrapper, migrator, migrations/*.sql, repos/
│   │       ├── routes/             # videos, tags, creators, collections, markers,
│   │       │                       # jobs, library, settings, events (SSE), media
│   │       ├── scanner/            # walk, incremental scan, filename parser, ignore rules
│   │       ├── media/              # ffmpeg/ffprobe, thumbnails, sprites, hashes, hls
│   │       └── jobs/               # queue, runner, persisted job state
│   │   └── test/
│   └── web/
│       └── src/
│           ├── routes/             # library, video/:id, tags, creators, collections, settings
│           ├── components/         # VideoCard, FilterBuilder, Player, Timeline, TagPicker...
│           └── lib/                # api client (Hono RPC), query hooks, formatting
├── packages/
│   └── shared/                     # zod schemas, DTO types, constants, name parser
├── data/                           # runtime state (gitignored): app.db, thumbs/, cache/, temp/
├── videos/                         # existing sample media (untouched; read-only library root)
├── PLAN.md
├── package.json
├── Dockerfile
└── AGENTS.md                       # generated once code exists: build/test/lint commands
```

### Runtime shape

- One Node process: Hono serves `/api/*` and the built SPA; SQLite (WAL) + thumbnails + sprites + HLS cache live in `data/` (configurable via `XMO_DATA_DIR`).
- Media files are never moved or written to. (Unlike Stash's `.stash` folder inside media dirs.) All derived artifacts live under `data/` and are keyed by video/file id + content hash.
- Config is env-first: `XMO_DATA_DIR` (default `./data`, container `/data`), `XMO_PORT` (8420), `XMO_HOST`, `XMO_FFMPEG_PATH`/`XMO_FFPROBE_PATH`; library roots are managed in the UI and stored in the DB as absolute paths valid inside the process environment.
- Single-user; optional password gate (scrypt via `node:crypto`, session cookie) for LAN exposure; off for localhost by default.

### Container design (Docker)

- Multi-stage build: web build -> server build -> slim runtime `node:26-bookworm-slim` with `ffmpeg` installed; run as the non-root `node` user.
- Volumes: `/data` (rw: DB, thumbnails, sprites, HLS cache, temp) and media mounted read-only under `/media` (or any path the user prefers; roots are added in the UI).
- Env: `XMO_DATA_DIR=/data`, `XMO_PORT=8420`, `XMO_HOST=0.0.0.0`, `TZ`; optional `user:`/`PUID`/`PGID` guidance in compose for host file permissions.
- `HEALTHCHECK` hits `/api/health` (includes ffmpeg/ffprobe detection). `docker compose up` example mounts a media folder and a named data volume; logs to stdout (structured JSON option).
- Image ffmpeg version may lag host ffmpeg 9.0; playback/remux/sprite code uses only long-stable flags and is verified inside the container in P2. Option: copy a static ffmpeg build for version parity if apt's version proves insufficient.
- No host-specific assumptions: POSIX paths inside the container, no native modules (built-in `node:sqlite`), no writes outside `/data` and OS temp.

### Data model (SQLite)

```
library_roots(id, path UNIQUE, name, scan_enabled, created_at)

files(id, video_id FK, path UNIQUE, size_bytes, mtime_ms, quick_hash, phash,
      status ['present'|'missing'], is_primary, probed_json, created_at, updated_at)

videos(id, title, details, recorded_at, rating 0-5, favorite, duration_ms,
       width, height, fps, video_codec, audio_codec, container, bit_rate,
       size_bytes, resume_ms, play_count, last_played_at,
       thumb_key, sprite_key, preview_key, created_at, updated_at, deleted_at)

tags(id, name UNIQUE COLLATE NOCASE, description, created_at)
video_tags(video_id, tag_id, PRIMARY KEY(video_id, tag_id))

creators(id, name UNIQUE COLLATE NOCASE, description)          -- persons / channels
video_creators(video_id, creator_id, PRIMARY KEY(...))

collections(id, name, description, created_at)
collection_videos(collection_id, video_id, position)

markers(id, video_id, start_ms, end_ms NULL, title, tag_id NULL, created_at)

saved_filters(id, name, filter_json, created_at)               -- smart collections

jobs(id, type, status, progress, message, error, created_at, started_at, finished_at)
settings(key PRIMARY KEY, value_json)
videos_fts(video_id, title, details)                           -- FTS5, when enabled
```

Notes:

- v1 is 1 primary file per video, but the `files` table and service layer are shaped for multiple files per video (parts, quality variants) from day one.
- Deletion of a file from disk -> `status = missing` (metadata preserved). A later scan that finds the same `quick_hash` relinks instead of creating a duplicate.
- `quick_hash` = SHA-1 over first 64 KiB + last 64 KiB + size (oshash-style, pure `node:crypto`, no xxhash dep). Full-file hash is opt-in later.
- `phash` = 64-bit DCT hash from an ffmpeg-generated 32x32 grayscale frame, computed in pure JS. Used for similar videos and duplicate detection.

### Core pipelines

**Scan (`POST /api/library/scan`)**

1. Job created, UI receives SSE progress.
2. Walk each enabled root (skip dotfiles, temp files, `.xmoignore` patterns, non-video extensions).
3. For each file: skip if `(size, mtime)` unchanged while `present`; probe new/changed files with ffprobe; compute `quick_hash`; if the hash matches a `missing` file, relink; else insert `files` + `videos` (parse title/date from filename).
4. Queue thumbnail generation (and later sprite/preview) through the ffmpeg concurrency limiter (default 2).
5. Files no longer seen in a root -> mark `missing`; finish job with counts and emit `scan.done`.

**Playback**

1. `GET /api/videos/:id/playback` returns a strategy: `direct` (browser-safe MP4/WebM + H.264/VP9/AV1/AAC/Opus) or `hls`.
2. Direct: `GET /api/media/files/:fileId/stream` with HTTP Range support.
3. HLS: `GET /api/media/videos/:id/hls/index.m3u8`; ffmpeg builds segments on demand into `data/cache/hls/<id>/<profile>/` (`-c copy` for H.264/AAC; libx264/aac transcode for incompatible sources), LRU-evicted by size budget.
4. `hls.js` player on the client; resume position synced to server on pause/exit; mark played near end.
5. All streaming routes resolve file ids through the DB and reject anything outside configured roots (no path traversal; no arbitrary path param).

**Jobs & live updates**

- `jobs` table + in-process queue with cancellation (`AbortController`).
- `GET /api/events` (SSE) streams `job.created|progress|log|done|error`; client invalidates TanStack Query caches on completion.
- Job types: `scan`, `thumbs-backfill`, `sprites-backfill`, `hashes`, `clean-orphans`, `export-metadata`.

**Filename parsing**

- Built-in rule for `Replay YYYY-MM-DD HH-MM-SS` and common patterns (`YYYY-MM-DD`, `S01E02`, `-` title separators).
- Result: title + recordedAt; user-editable, and re-parse available from the video page.
- Parsing logic lives in `packages/shared` so server and web tests share it.

### Thumbnails & scrub previews (core)

- **Poster thumbnail (P1)**: one ~640px-wide WebP per video, frame sampled at ~25% of duration (fallback to ffmpeg `thumbnail` filter over the first 30 s if black/short). Stored as `data/thumbs/<fileId>-<quickHash>.webp`, served immutable with long cache headers. Placeholder tile until generated.
- **Scrub sprite sheets (P2)**: ffmpeg samples at a duration-dependent interval aiming for ~150 frames (2 s interval for these 5-minute replays), scales to 160x90 tiles, and tiles them into 10x10 sheets (WebP), e.g. `sprite-0.webp`, `sprite-1.webp`. A small metadata record (tile size, cols/rows, intervalMs, sheet keys, frameCount) is stored with the video — no per-frame image files.
- **Where scrubbing appears**: video-card hover scrubs through sprite frames; the player timeline shows the matching frame on hover and while dragging the scrubber (custom timeline component, no heavy player framework); the detail page can show a storyboard strip.
- **Generation**: runs through the same job/queue pipeline as thumbnails (`thumbs`, `sprites` jobs with SSE progress, backfill job for existing libraries). Regeneration is automatic when a file changes; cache keys include the quick hash.
- **Preview clips (P4, optional)**: short muted WebM/MP4 (~6 s, 480p) per video for card hover autoplay, opt-in per library because of disk/CPU cost; same pipeline, LRU-evicted with the cache budget.

### Tags & filters (core)

- **Tag model**: unique case-insensitive names, optional description, optional color; many-to-many with videos; tag rename merges duplicates; delete is confirmed and removes links; autocomplete endpoint returns names + counts. Creators mirror tags for people/channels; markers may carry a tag; collections are ordered manual playlists.
- **Filter model**: one JSON object shared via Zod (`packages/shared`), mirrored in URL search params so every view is bookmarkable/shareable:
  - text `q` (FTS5 MATCH when available, `LIKE` fallback), `tags: { includeAll[], includeAny[], exclude[] }`, `creators`, `collections`, `rating` range, `favorite`, `played`/`unplayed`, `hasMarkers`, `minDurationMs`/`maxDurationMs`, `minHeight`/`maxWidth`, `recordedFrom`/`recordedTo`, `addedFrom`/`addedTo`, `sort`, `cursor`.
  - Server compiles filters to SQL with `EXISTS` subqueries for tag/creator/collection groups (OR within `includeAny`, AND across groups, `NOT EXISTS` for excludes) and a cursor for stable infinite scroll.
- **Saved filters**: named filter JSON stored in `saved_filters`, shown as smart-collection chips/entries; editing a saved filter overwrites it; duplicate/rename supported.
- **UI**: filter builder panel (collapsible sections with counts), active-filter chips, tag picker with create-in-place, bulk selection (add/remove tags, rating, favorite, add to collection), and tag/creator/collection pages that link to the filtered library.
- Hierarchical/nested tags are deferred (`parent_id` can be added later without breaking the model).

### API sketch (Hono RPC, JSON; all video mutations accept bulk ids)

```
GET    /api/health                       -> versions, ffmpeg status, db version
GET    /api/events                       -> SSE (job + scan progress)

GET    /api/library/roots                POST /api/library/roots  DELETE /api/library/roots/:id
POST   /api/library/scan                 POST /api/library/scan/:rootId

GET    /api/videos?q=&tag=&tagExclude=&creator=&collection=&rating=&favorite=
                   &minDuration=&maxDuration=&minHeight=&from=&to=&sort=&cursor=
GET    /api/videos/:id
PATCH  /api/videos/:id                   POST /api/videos/bulk
DELETE /api/videos/:id                   (moves files to trash; hidden from catalog)
GET    /api/trash                         POST /api/trash/:id/restore   DELETE /api/trash/:id   DELETE /api/trash
GET    /api/videos/:id/playback
POST   /api/videos/:id/progress          -> { positionMs }
GET    /api/media/files/:fileId/stream   -> Range-capable / direct
GET    /api/media/thumbs/:key            -> cached thumbnail/sprite (immutable, long cache)
GET    /api/media/videos/:id/hls/*       -> playlist + segments

GET/POST/PATCH/DELETE /api/tags, /api/creators, /api/collections
POST   /api/collections/:id/videos       PATCH reorder
GET/POST/PATCH/DELETE /api/videos/:id/markers
GET/POST/DELETE /api/saved-filters
GET    /api/jobs                          GET /api/jobs/:id
GET    /api/settings                      PATCH /api/settings
```

### Frontend pages

- **Library (home)**: virtualized grid/list; top bar with search, sort, view toggle, selection mode; filter builder (text, tags include/exclude, creators, collections, rating, favorite, duration, resolution, date range, has markers, played/unplayed); saved filters as chips; infinite scroll.
- **Video detail**: player with timeline (chapter/marker ticks), resume banner, metadata sidebar (title, details, date, tags, creators, rating, favorite), file info (path, codec, bitrate, hashes, sizes), markers editor, similar videos (pHash), re-parse-from-filename.
- **Tags / Creators / Collections**: list + count, click-through to filtered library.
- **Collections**: manual ordered playlists with play-all/shuffle.
- **Settings**: library roots + scan button, ffmpeg status, playback prefs (autoplay, default volume), job history/logs, optional password, data location, about.
- **UX**: dark-first theme; keyboard (`/` search, `Space` play/pause, `F` fullscreen, `J/K/L` seek, `E` edit, arrows navigate grid); toasts for job results; empty states explaining how to add a library root.

---

## 4. Phased delivery (each phase demoable with the sample videos)

| Phase                                    | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Done when                                                                                                                                                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P0 Foundations**                       | npm workspaces; Hono server; `node:sqlite` + migrator + first schema (including tags/creators/collections/markers tables); env-driven config (`XMO_DATA_DIR`, `XMO_PORT`, `XMO_HOST`, ffmpeg paths, container-ready); `/api/health` with ffmpeg detection; Vite React shell + Tailwind/shadcn; Biome/Vitest wired; `npm run dev` runs both.                                                                                                                                                | `npm run dev` opens the shell; health shows ffmpeg 9.0 and DB version; lint + tests pass; no absolute host paths in code or config defaults.                                                                                                |
| **P1 Scan & catalog**                    | Library roots CRUD; recursive scanner with ignore rules; ffprobe extraction; quick hash; `Replay ...` filename parser; poster thumbnail generation + backfill job; persisted jobs + SSE progress; video list/detail APIs + grid + detail page skeleton.                                                                                                                                                                                                                                    | Scan `videos/` -> 4 videos with correct titles/dates/durations/resolutions and poster thumbnails; re-scan is a no-op; moving a file then rescanning keeps metadata; missing files flagged.                                                  |
| **P2 Playback, scrub previews & Docker** | Direct Range streaming; HLS remux (`-c copy`) + transcode fallback; hls.js player; seek, fullscreen, PiP, keyboard shortcuts; resume + play count + mark played; streaming security checks; segment cache eviction. **Scrub sprites**: ffmpeg sprite-sheet pipeline + metadata, timeline hover/drag preview in the player, card-hover scrubbing in the grid. **Docker**: multi-stage Dockerfile + compose (non-root, `/data` volume, read-only media mounts, healthcheck, bundled ffmpeg). | Any sample MKV plays in Chrome/Edge/Firefox, seeking is accurate, resume survives reload, CPU near zero (copy remux); hovering/dragging shows correct scrub frames; the same scan + play + scrub flow works from the Docker image on Linux. |
| **P3 Tags, filters & curation**          | Tags, creators, collections, rating, favorite; markers (create on timeline, edit, filter); tag rename/merge/delete; bulk edit; filter builder (tags include-all/any/exclude, creators, rating, duration, resolution, dates, state) + URL-synced filters; FTS + ranked search; saved filters ("smart collections").                                                                                                                                                                         | Tag 2 replays, make a collection, add a marker, save a "Replay, unplayed, >4 min" filter; it persists and is shareable by URL; bulk operations and tag merge work.                                                                          |
| **P4 Rich browsing**                     | Hover preview clips (opt-in, LRU-cached); pHash similar/duplicates view; stats dashboard; play-all/shuffle/queue; storyboard strip on detail page; export/import metadata JSON; optional `.nfo`/sidecar import.                                                                                                                                                                                                                                                                            | Hovering a card autoplays a preview clip; similar videos surfaces near-identical phash pairs from copied fixtures; export/import round-trips tags/markers/collections.                                                                      |
| **P5 Hardening**                         | Optional password auth; multi-arch image; backup/restore of DB + derived caches; performance pass on a 1,000-file synthetic library; Playwright E2E (scan -> play -> scrub -> tag -> filter); docs + `AGENTS.md`; GitHub Actions.                                                                                                                                                                                                                                                          | `docker compose up` on a clean machine scans a mounted library, plays an MKV, and scrubs; E2E green; README quickstart.                                                                                                                     |

Rough effort: P0–P2 is the MVP (~4–6 focused days for one agent), P3–P5 another ~5–8. Stop after P2 if the goal is just "Stash-like viewer with scrub previews"; P3 is required for the tags/filters ask.

---

## 5. Risks and mitigations

- **MKV/HLS remux complexity** (segment alignment, audio-only files, variable fps, seeking glitches): timebox in P2; fallback is fMP4 remux over a pipe with `?start=` seeking; keep direct-play fast path. Only H.264/AAC sources are guaranteed here.
- **`node:sqlite` maturity**: isolate behind `db/` wrapper; `better-sqlite3` is a drop-in escape hatch if needed.
- **Non-H.264 codecs / HEVC**: transcode fallback profile; surface a "transcoding" badge in the player.
- **Long file hashing on big libraries**: default to quick hash (head+tail+size); full hash is on-demand only.
- **File watching on network shares / Windows**: chokidar polling option; manual scan is always the source of truth; rename/move handled by hash relink.
- **Path safety**: never accept raw filesystem paths in media routes; file ids only, validated against roots.
- **Scope creep toward full Stash parity**: explicit non-goals above; scraping/plugins are a separate future project.
- **Sprite/HLS cache disk growth**: derived caches are bounded by a configurable budget with LRU eviction; sprites are ~1–2 MB per 5-minute video, so a 1,000-video library is manageable; regeneration is cheap and on-demand.
- **Docker media permissions / ffmpeg parity**: non-root user must be able to read mounted media; document `user:`/PUID guidance and test with read-only mounts. Verify remux/sprite flags inside the image's ffmpeg (not just host 9.0); use a static ffmpeg build in the image if apt's version lags.
- **Single-user assumption**: auth is a simple password gate, not accounts/roles; revisit only if needed.

---

## 6. Confirmed / assumed before building

Confirmed from feedback:

- Docker is the eventual deployment target -> container-ready from P0, working image + compose in P2, multi-arch/hardening in P5.
- Thumbnails and scrub previews are core -> poster thumbs P1, scrub sprites + timeline/card scrubbing P2, preview clips P4.
- Tags and filters are core -> schema from P1, full tag/filter-builder/saved-filters experience P3.

Defaults I will proceed with unless corrected:

1. **Scope**: SFW personal video library first; no performers/studios/stash-box/scrapers/images/galleries in v1.
2. **Stack**: full TypeScript on Node 26 (Hono + node:sqlite + React 19/Vite), no Go.
3. **Deployment**: self-hosted web app, Docker-first for servers, `npm run dev`/`npm start` for local dev.
4. **Auth**: single-user, no login on localhost, optional password for LAN.
5. **Clean-room**: no compatibility layer for existing Stash databases or its GraphQL API. If importing an existing Stash library matters, say so early.
6. **Name/port**: working name `xmo-ruto`, server default port `8420` (avoids clash with Stash's 9999); rename freely.

P0 starts with `git init`, workspace scaffolding, and the P0 acceptance checklist above.

---

## 7. Implementation status (v0.1.0)

Implemented and verified on this machine (Node 26.13, ffmpeg 9.0 host, ffmpeg 5.1.9 in Docker, Edge headless browser):

- **P0 Foundations** — done: npm workspaces, Hono server, `node:sqlite` + migration, env-driven config, `/api/health` ffmpeg detection, Vite React shell with Tailwind v4, Biome/Vitest, SSE event bus, job queue.
- **P1 Scan & catalog** — done: library roots CRUD, recursive scanner with ignore rules and `.xmoignore`, ffprobe metadata, quick hash, filename parser (`Replay ...` → title + recordedAt), WebP poster thumbnails, persisted jobs with progress, video list/detail APIs, virtualized library grid. Verified against the four `videos/Replay *.mkv` samples (1280×720@60 H.264/AAC, ~5 minutes each).
- **P2 Playback, scrub previews & Docker** — done: direct Range streaming; on-demand HLS remux (`-c copy`) for the sample MKVs with transcode fallback; hls.js player with custom timeline, keyboard shortcuts, resume, play count, markers, fullscreen, PiP; sprite-sheet scrub previews (2 sheets / ~150 frames per sample) in the player timeline and on card hover; multi-stage Dockerfile + compose verified end-to-end (scan, thumbnails, sprites, HLS playlist/segments and browser playback inside the container).
- **P3 Tags, filters & curation** — done: tags (create/edit/merge/delete, colors), creators, collections (ordered, drag-and-drop), markers with optional tag, ratings/favorites, bulk bar (tag/untag/collection/rating/favorite), filter builder covering the schema fields, URL-synced filters, FTS5 search with prefix matching, saved filters, similar videos (pHash hamming distance).
- **Home page, rail and previews** — Start/Home page at `/` ("Your deck.") with a mono stat ticker, an "On deck" hero for the paused video, and numbered sections Up next / Random (Reshuffle) / Fresh from the scanner / Starred / Shelves (fanned folder stacks); collapsible rail toggled between full and icons-only with grouped nav, folder tree, saved-filter tree and footer totals; replay cards with caption row, hover scrub, mono duration stamp, circular pick, amber star, resume bar; blur-previews privacy toggle (`html[data-blur="on"]`, persisted); top job progress bar; `GET /api/stats`, `inProgress` and `rootId` filters and `lastPlayed` sort. `/library` hosts the filterable grid, with a Shuffle button that switches to random order and reshuffles on repeat presses (mirrored on Android).
- **Visual identity** — after an initial pass modelled on a local demo page (since removed), the UI was restyled into xmo-ruto's own "replay deck" flavour: warm graphite surfaces, amber signal colour + mint accents, Bricolage Grotesque display / JetBrains Mono data type, caption-below cards, fanned shelf stacks and editorial numbered section headings — no demo colours, hatch marks, slanted rooms or glow effects remain.
- **Partial files & ignore patterns** — `PARTIAL_FILE_PATTERNS` (`*.part`, `*.part.*`, `*.tmp*`, `*.partial*`, `*.crdownload`, `*.download`, `*.filepart`, `*.opdownload`, `*.aria2`, `*.!qB`, `*.!ut`, `*.bc!`, `*.xltd`, `*.dtapart`, `*.megasync`) are always skipped by the scanner and the folder watcher; settings `ignorePatterns` and per-root `.xmoignore` add extra globs (also honoured by the watcher's `ignored` filter). Settings UI has an "Extra ignore patterns" editor.
- **Filename mapping & review queue** — schema v2 adds `videos.code` (studio code) and `pending_files`. `packages/shared/src/mapping.ts` applies ordered regex rules (`$<group>` templates for title, studio code and performer list, plus a split pattern for performers) and falls back to the built-in filename parser. The default rule matches `Performers - Title - Studio`, maps the title to `$<performers> - $<title>`, the studio code to `$<studio>` and splits `$<performers>` by `\s*[,&]\s*`. Newly discovered files are queued in `/review` (Settings → Filename mapping edits rules, tests a filename and toggles review vs. auto-import); accepting creates the video, auto-creates performer creators, and ingests metadata/previews (`ingest` job for bulk accepts, synchronous for a single accept). Ignored files can be restored, mapping changes re-apply to unedited pending files, and `accept-all` supports `onlyMatched`.
- **Auth, API keys & Android releases** — schema v3 adds `users`, `sessions`, `api_keys`, `android_releases`. The app is locked behind a single owner account seeded as **admin / ruto** when the database is empty (scrypt password hash, 30-day HTTP-only session cookie, `XMO_AUTH_USER`/`XMO_AUTH_PASSWORD` override, changeable in Settings → Account) with HTTP Basic accepted on every protected API route (short verification cache). API keys (`xmo_…`, SHA-256 stored) work via Bearer or `X-API-Key` for scripts but cannot manage keys/password. Settings has Account, API keys, and Android releases panels; `POST /api/android/releases` (multipart APK) + `/latest` + authenticated download back the Android companion's auto-update flow, and `npm run publish:android` uploads from the CLI.
- **Trash & deletion jobs** — schema v4 adds `files.trash_path`. Deletion choices are queued server jobs returning a `JobDto`: `DELETE /api/videos/:id` queues `trash-video` (flags `videos.deleted_at` without touching files), and `DELETE /api/trash/:id` queues `delete-video` (unlinks present source files inside managed roots, prunes derived previews and removes the DB record). `DELETE /api/trash` queues `empty-trash`, which permanently deletes every flagged video the same way (pruning derived previews once at the end); the Trash page's Empty trash button queues it after confirmation. `GET /api/trash` lists flagged videos and `POST /api/trash/:id/restore` clears the flag synchronously. `DELETE /api/creators/:id` queues `delete-creator` with `deleteVideos: false` (creator record and portrait only), while `POST /api/creators/:id/delete-videos` queues it with `deleteVideos: true` (also deletes linked videos, files and trashed copies). Web shows progress in the rail/top bar and job history; Android polls `GET /api/jobs/:id` and shows progress before refreshing. The web rail and Android Settings link to a Trash review screen.
- **Creator images & card page** — schema v5 adds `creators.image_key`; creator portraits are stored under `data/creator-images/<id>-<hash>.<ext>` and served by `GET /api/media/creators/:id/image`. `PUT /api/creators/:id/image` accepts multipart `image` uploads or JSON `{ imageBase64 }` (JPEG/PNG/WebP/GIF up to 5 MB, sniffed by magic bytes), `DELETE /api/creators/:id/image` clears the portrait, and deleting a creator removes its image. The Creators page is a portrait card grid with image upload/replace/remove in the create and edit modals; the API also supports importing Stash performer `image_base64` portraits.
- **Video uploads** — `POST /api/library/uploads?fileName=…` streams a raw video body (up to 8 GB) into the managed `data/uploads/` folder, auto-registered as the **Uploads** library root. Uploads are sanitized/extension-checked, renamed on collision, hashed and then registered through the scanner invariants (relink missing matches, dedupe present matches, queue on Review or auto-import + ingest job). The Library page has an **Upload** dialog with drag-and-drop, per-file progress and outcome labels; the Android app streams picked documents from Settings → Library → **Upload videos**.
- **Misaka progress & crash recovery** — schema v9 adds `misaka_moves` (one row per file: source, planned/actual destination, size, status, error, timestamps). The `move-misaka` job records planned destinations upfront and updates each row as it copies/verifies/relocates/deletes (`pending → copying → copied → relocated → done`, or `failed`/`cancelled`). `recoverMisakaState()` runs at bootstrap and via `POST /api/misaka/check`: removes partial temp files, checks stored quick hashes/sizes, completes verified interrupted moves (relocating DB and deleting leftover sources only after verification), rolls back invalid stray copies, reconciles interrupted jobs as done/error, reports missing/corrupt files or unreferenced files, and saves a report. The web `/misaka` page shows Misaka totals, live job progress/per-file rows, cancel, and the recovery report with Run checks; Android polling shows job progress in the notice.
- **Misaka local storage** — schema v8 adds `library_roots.kind`. Setting `XMO_MISAKA_DIR` registers a managed `Misaka` root (scanning/watching disabled); the prod compose mounts host `/home/apps/media/private` at `/media/misaka`. **Move to Misaka** on a video (web + Android) or creator queues the `move-misaka` background job, which streams each present file to the same relative path under Misaka, verifies size/quick hash, updates `files.path` in place so playback, thumbnails and sprites are unchanged, then deletes the source (B2) copy. `GET /api/misaka/status` drives the UI option and `VideoSummary.onMisaka` shows the Misaka indicator.
- **Folder tree & subfolder filters** — `GET /api/library/folders` derives a root/subfolder tree from present files with subtree video counts; `GET /api/videos` accepts a `folder` param (relative path within `rootId`, traversal rejected). The web rail renders an expandable subfolder tree with counts and the folder filter lists nested folders; the Android Library tab has a **Library / Folders** view toggle with an expandable folder pane that opens a folder's videos.
- **Hentai shows** — files under a folder named `Hentai` are parsed as shows: the immediate show folder names the show, filenames `<show> - <episode> [metadata]` keep only the episode, and bracketed metadata is ignored (hardcoded `hentai-show` mapping rule for scan/reparse). `GET /api/shows` groups present files by show and `GET /api/shows/:id` returns episodes ordered by episode number; the web rail has a **Shows** page + detail view and the Android app has a **Shows** tab + detail screen. Hentai files do not create or keep creators (bootstrap clears stale links and orphaned creator rows), and `CreatorDto.javVideoCount` powers a **JAV** show/hide toggle in the web and Android Creators filters.
- **Creator & video deletion jobs** — creator and video deletions all run through the persisted job queue: `trash-video` (flag for deletion), `delete-video` (permanent video removal), `empty-trash` (permanent removal of all trashed videos) and `delete-creator` (creator only, or creator plus all linked live/trashed videos, files and trashed copies when requested via `/delete-videos`), each pruning derived previews where relevant. Android and web poll/stream `GET /api/jobs/:id` or SSE progress instead of deleting files synchronously in the request.
- **Progressive HLS transcode** — transcoded HLS serves a synthesized complete VOD playlist immediately (duration/fps-derived 4 s segment grid), spawns an ffmpeg per cache key writing segments atomically with forced keyframes, waits near the encode frontier, restarts ffmpeg with `-ss` for forward/backward seeks so only the target segment is generated, stops idle encodes after 30 s, and keeps legacy complete caches readable. Verified on a 22-minute 1080p 48 fps HEVC/Opus MKV (Edge headless with hls.js): playlist ~0.2 s, first play ~1.5 s, seeks ~0.5–1.6 s, resume jumps straight to the target segment, end-of-file reaches `ended` with 0 errors/bad responses.
- **Embedded subtitles** — ffprobe subtitle streams are exposed as `PlaybackInfo.subtitles`; the web player has a Subtitles menu (Off + tracks, default track auto-selected) backed by on-demand, cached ASS/SRT/WebVTT-to-WebVTT conversion at `GET /api/media/videos/:id/subtitles/:track` (drawing-path cues removed, cues styled as outlined floating text). Android enables Media3's subtitle button and overrides `CaptionStyleCompat` so subtitles keep embedded styling without the white-on-black CC box. Bitmap subtitles (PGS/VobSub/DVB) are listed as unsupported on web and play through ExoPlayer's image renderer on Android.
- **Theatre mode** — the web player has a theatre button (and `T` shortcut) alongside PiP and fullscreen: it expands the player to the full content width (height-capped to the viewport), hides the video header, sidebar and similar row, and exits with the button again, `T`, or `Escape`.
- **Tests** — 30 shared tests, 77 server tests (integration uses ffmpeg-generated clips; `auth.test.ts` covers setup/sessions/keys/releases), `e2e/smoke.mjs` browser smoke with real HLS playback (auto setup/login, verified against the host build, the Vite dev proxy and the Docker container; 0 console errors).
- **Docs/deploy** — README, AGENTS.md, Dockerfile, .dockerignore, docker-compose.yml.

Deviations from the plan as written:

- HLS remux playlist requests await the full remux before answering (fast with `-c copy`, cached as a complete VOD playlist). HLS transcode does not await the encode: it serves a synthesized complete VOD playlist immediately and generates 4 s segments on demand (forced keyframes, seek jumps via `-ss`, background ffmpeg per cache key), so 22-minute HEVC files start playing in ~1–2 s and seeks generate only the target segment rather than blocking on a full transcode.
- Pagination is `limit`/`offset` (with total count) rather than cursor-based.
- Saved filters persist the encoded filter param object as JSON (`encodeVideoFilter` output), not the raw DTO.
- Container detection prefers the file extension (with ffprobe format_name fallback) so `.mp4` is not misreported as `mov`.
- Auth is intentional single-user weak auth over HTTP (one account, Basic/cookie/API keys, no roles or rate limiting); put it behind a TLS reverse proxy if exposed. The server is no longer open by default.
- The UI omits the staging "addedFrom/addedTo" filters (API supports them) to keep the filter panel compact.

Still open (P4/P5 leftovers):

- Hover preview video clips (opt-in WebM/MP4) — sprites cover scrubbing today.
- Stats dashboard, play queue / play-all ordering beyond opening the first collection video, `.nfo`/sidecar import, metadata export/import JSON.
- Multi-arch Docker build verification, backup/restore helper, 1,000-file performance pass, GitHub Actions workflow.
- Stash database/API compatibility remains explicitly out of scope.
