# AGENTS.md

## Project overview

Scope: this file covers the **xmo-ruto** web app in `webapp/`; run all app commands from this folder. Workspace-level structure (sibling apps at the repo root) is described in the repo-root `AGENTS.md`.

xmo-ruto is a self-hosted video library ("remake of Stash"): it scans folders of videos, extracts metadata, generates thumbnails and scrub-preview sprite sheets, and serves a dark-first web UI with browser playback, tags, creators, collections, markers, filters and saved filters.

- Backend: TypeScript on Node >= 26, Hono + zod, built-in `node:sqlite` (no native deps), ffmpeg/ffprobe via `child_process`.
- Frontend: React 19, Vite 8, TanStack Router + TanStack Query + TanStack Virtual, Tailwind CSS v4, hls.js, lucide-react.
- Shared: `@xmo/shared` holds zod-validated DTOs, the video filter encoder/decoder, filename parser and sprite-frame math.
- Deployment: one Node process serves `/api/*` and the built SPA. Multi-stage Dockerfile + compose include ffmpeg.
- `PLAN.md` is the design/roadmap; keep its "Implementation status" section current when finishing features.

## Repository layout

- `apps/server/src/index.ts` — bootstrap + HTTP server + folder watcher wiring.
- `apps/server/src/bootstrap.ts` — creates data dirs, opens/migrates SQLite, seeds the owner account from `XMO_AUTH_USER`/`XMO_AUTH_PASSWORD` (defaults `admin` / `ruto`; only when `users` is empty), builds `AppContext` (db, config, env, bus, jobs, log).
- `apps/server/src/app.ts` — Hono app: error mapping, route registration, SPA static serving.
- `apps/server/src/auth.ts` — cookie/API-key/Basic principal resolution, `/api/*` middleware (public paths only), session cookie helpers, account-only guard for keys/password.
- `apps/server/src/config.ts` — env config (`XMO_*`), workspace-root discovery, data path helpers (incl. `android-releases/`).
- `apps/server/src/db/` — `database.ts` (open/pragmas/txn), `migrations.ts` (numbered SQL, `PRAGMA user_version`), `videos.ts` (list/filter SQL, hydration, mutations, markers, similar), `taxonomy.ts` (tags/creators/collections/saved filters, `ensureCreators`), `pending.ts` (review-queue rows, mapping re-parse, accept/ignore/restore/prune), `misc.ts` (roots, jobs, settings), `stats.ts` (library totals + per-root previews for `/api/stats`), `auth.ts` (scrypt users, sessions, hashed API keys), `releases.ts` (Android APK release metadata).
- `apps/server/src/media/` — `exec.ts` (spawn wrapper), `probe.ts`, `hash.ts` (quick hash + DCT pHash), `thumbs.ts`, `sprites.ts`, `previews.ts` (ensure thumb/sprite for a video), `ingest.ts` (`probeAndUpdate`, `ingestVideo` for newly accepted files), `hls.ts` (strategy, on-demand HLS, cache eviction, primary file lookup).
- `apps/server/src/scanner/` — `walk.ts` + `ignore.ts` (recursive listing, `.xmoignore`), `scan.ts` (incremental scan, relink, pending review queue, previews), `prune.ts`, `watcher.ts` (chokidar).
- `apps/server/src/jobs/` — `bus.ts` (SSE event bus), `queue.ts` (sequential persisted job queue, progress throttling, cancel), `handlers.ts` (`scan`, `ingest`, `thumbs-backfill`, `sprites-backfill`, `clean`).
- `apps/server/src/routes/` — `system.ts`, `library.ts`, `pending.ts`, `videos.ts`, `taxonomy.ts`, `media.ts`, `helpers.ts`, `auth.ts` (status/setup/login/logout/me/password), `keys.ts` (API key CRUD), `android.ts` (APK release upload/list/latest/download/delete).
- `apps/server/test/` — `helpers.ts`, `api.test.ts` (integration, generates clips with ffmpeg), `auth.test.ts` (setup, sessions, keys, releases), `scanner-ignore.test.ts`, `unit.test.ts`.
- `apps/web/src/` — `main.tsx`, `router.tsx`, `styles.css` ("replay deck" theme: warm graphite, amber accent on the indigo scale, Bricolage Grotesque + JetBrains Mono, `.piece*` cards, `.shelf-art`, `html[data-blur]`), `lib/` (`api.ts`, `auth.tsx` login/setup gate, `queries.ts`, `events.tsx`, `prefs.tsx`, `format.ts`), `components/` (AppShell rail + sign-out, AccountPanel [account/API keys/Android releases], Player, VideoGrid/VideoCard, FilterPanel, SavedFilters, BulkBar, Picker, AssignmentsEditor, MarkersEditor, ui), `pages/` (`HomePage` at `/`, `LibraryPage` at `/library`, `ReviewPage` at `/review`, `VideoPage`, `TagsPage`, `CreatorsPage`, `CollectionsPage`, `CollectionPage`, `SettingsPage`).
- `packages/shared/src/` — `types.ts`, `filter.ts`, `filename.ts`, `mapping.ts` (filename mapping rules/types/templates/validation), `sprite.ts`, `constants.ts`.
- `e2e/smoke.mjs` — browser smoke script using `playwright-core` + installed Edge/Chrome (auto-setup/login).
- `scripts/publish-android.mjs` — uploads an APK to a running server using `XMO_API_KEY` (reads version from `androidapp/app/build.gradle.kts` by default).
- `videos/` — sample replay MKVs (git-ignored, local only); `data/` — runtime state (git-ignored).

## Commands

Run from the project root (`webapp`; Windows PowerShell; use `npm` — pnpm is not installed):

- `npm install` — install all workspaces.
- `npm run dev` — API (`tsx watch`, port 8420) + Vite dev server (port 5173, proxies `/api` including SSE). Open http://127.0.0.1:5173.
- `npm run build` — build web (`apps/web/dist`) then bundle server (`apps/server/dist/index.js` via esbuild).
- `npm start` — run the production bundle on http://127.0.0.1:8420.
- `npm test` — shared tests + server tests (real ffmpeg, temp data dirs, ~6 s; 38 server tests incl. unit tests).
- `npm run typecheck` — `tsc --noEmit` for shared, server, web.
- `npm run lint` / `npm run lint:fix` — Biome check / auto-fix (formatting + lint).
- `npm run e2e` — headless browser smoke against a running server (`XMO_BASE_URL` overrides target; set `XMO_BROWSER_PATH` if Edge/Chrome is not in a standard location).
- Docker: `docker build -t xmo-ruto:local .`, `docker compose up --build -d`.

## Architecture notes and conventions

- **Data model**: `videos` (metadata, rating, favorite, resume/play state, preview keys/state, pHash) 1—N `files` (path, size, mtime, quick hash, status present/missing, is_primary). Tag/creator/collection relations are join tables with `ON DELETE CASCADE`. Markers belong to a video and may reference a tag. Saved filters store an encoded filter param object as JSON.
- **Scanner invariants**: media files are never written to. Derived files live under `XMO_DATA_DIR` (`thumbs/<fileId>-<hash16>.webp`, `sprites/<fileId>-<hash16>/sprite-000.webp…`, `cache/hls/<videoId>-<hash16>-<c|t>/`). Unseen files are marked `missing`; a new file whose quick hash matches a `missing` file is relinked (keeps video id, tags, markers). A hash match against a present file inserts a secondary `files` row. Brand-new files are inserted into `pending_files` with their filename-mapping result when `settings.reviewNewFiles` is true (default) and wait on `/review`; pending rows are skipped on later scans and pruned when their file disappears. Accepting (`acceptPendingFile`) creates the video + file, auto-creates performer creators, deletes the pending row and runs `ingestVideo` (`probeAndUpdate` + thumb + sprites; synchronous for single accept, `ingest` job for accept-all). Partial/in-progress names and folders (`PARTIAL_FILE_PATTERNS` in shared: `*.part`, `*.tmp*`, `*.partial*`, `*.crdownload`, `*.filepart`, `*.aria2`, `*.!qB`, `*.bc!`, `*.xltd`, …) are skipped by both `walkMediaFiles` and the watcher's `ignored` filter; `settings.ignorePatterns` adds extra globs on top of `.xmoignore` for both. `.xmoignore`/pattern changes take effect on the next scan; watcher refreshes on settings changes.
- **Filename mapping**: `packages/shared/src/mapping.ts` is the single source of truth (`DEFAULT_FILENAME_RULES`, `applyFilenameMapping`, `filenameRuleSchema`, `validateFilenameRule`, `sanitizeFilenameRules`). Rules run in order on the filename without extension, templates substitute `$<group>`, performers are split into creators, and unmatched files fall back to `parseFilename`. `settings.filenameRules` changes re-parse unedited pending rows; `videos.code` stores the studio code and is editable on `VideoPage`; `/api/videos/:id/reparse` uses the rules too.
- **Trash**: `DELETE /api/videos/:id` moves present files to `data/trash/<videoId>/`, keeps the original `files.path` for restore, stores the moved path in `files.trash_path`, sets `files.status = 'trashed'` and `videos.deleted_at`. `GET /api/trash` lists trashed videos, `POST /api/trash/:id/restore` moves files back (409 when the original path is occupied) and `DELETE /api/trash/:id` removes the trash files and DB record. Trashed videos stay out of `/api/videos`, playback and stats totals; thumbnails remain readable for the Trash UI, and `/api/stats.trash` counts them.
- **Playback**: `chooseStrategy()` in `media/hls.ts` decides `direct` (mp4/m4v/mov/webm + h264/vp8/vp9/av1 + aac/mp3/opus/vorbis) vs `hls`. HLS generation is lazy, deduplicated per cache key, writes to a temp dir then renames; video is remuxed (`-c copy`) when h264 + aac/mp3/none, otherwise transcoded to h264/aac. HLS cache is LRU-evicted against `settings.cacheBudgetMb`.
- **Filters**: the single source of truth is `packages/shared/src/filter.ts` (`videoFilterSchema`, `decodeVideoFilter`, `encodeVideoFilter`, `filterToQuery`, `normalizeSearch`). The library page (`/library`) uses encoded filter params as router search state; the API decodes `c.req.query()` with the same helper. Sort/page fields use defaults from the schema. `rootId` filters by library folder (SQL prefix match against `files.path`), `inProgress` means `resume_ms > 1000`.
- **Home vs Library**: `/` is the start page (kicker + "Your deck." heading + `/api/stats` ticker, On deck hero, then numbered rows for Up next / Random / Fresh from the scanner / Starred / Shelves). `/library` holds the filter builder, search, saved filters and virtualized grid. Keep filter state in the URL on `/library` only.
- **Preferences**: `lib/prefs.tsx` stores rail mode (`full`/`mini`), the blur-previews toggle and the global mute toggle in `localStorage`; blur applies via `html[data-blur="on"]` CSS and reveals card thumbnails/sprites on hover, and mute forces all player audio muted. The rail folder/saved-filter trees read from `/api/stats` and `/api/saved-filters`.
- **API conventions**: camelCase JSON DTOs defined in `packages/shared/src/types.ts`; DB rows map in `db/videos.ts` (`hydrateVideos`, `toTagDto`, …). Throwing `HTTPException` via `routes/helpers.ts` (`badRequest`, `notFound`, `conflict`, `httpError`) produces `{ error }`. Validate bodies with zod through `jsonBody(c, schema)` (empty body is treated as `{}`). `registerAuthRoutes` installs the `/api/*` auth middleware first; add new public paths only to `PUBLIC_PATHS` in `auth.ts`. Route handlers get the principal via `getAuth(c)` / `optionalAuth(c)`; management routes use `requireAccountAuth(c)` (rejects API keys). Route mutations that change catalog content should publish `{ type: "library" }` on `ctx.bus` or invalidate via queries on the client.
- **Auth & API keys**: single owner account (`users.password_hash` = `scrypt$salt$hash`), stateless-free sessions stored hashed in `sessions` (`xmo_session` HTTP-only cookie, 30 days), hashed `api_keys` (`xmo_…`, prefix stored for display, last_used_at updated on use). Protected endpoints accept session cookie, HTTP Basic (short in-memory verification cache, still compares the current password hash), `Authorization: Bearer <key>` or `X-API-Key`. Public API paths: `/api/health`, `/api/auth/status`, `/api/auth/setup`, `/api/auth/login`, `/api/auth/logout`. Web login/setup lives in `lib/auth.tsx` (wraps EventsProvider/Router; global 401 handler drops back to login). Android uses Basic or a Bearer API key on every request (including media/thumbnails).
- **Android releases**: `android_releases` rows point at `data/android-releases/<file>.apk`; `POST /api/android/releases` is multipart (`apk`, `versionCode`, `versionName`, `notes`), rejects duplicate version codes, stores SHA-256 and serves via `GET/HEAD /api/android/releases/:id/download`. `/latest` returns the highest `versionCode`; Android compares it to `BuildConfig.VERSION_CODE` and downloads with its authenticated OkHttp client.
- **Jobs**: register handlers in `jobs/handlers.ts`; use `ctx.progress(fraction, message)` and `ctx.throwIfAborted()`; long ffmpeg calls accept `ctx.signal`. SSE events are `job` / `job.done` / `library`; the client (`lib/events.tsx`) invalidates query caches from them.
- **DB changes**: add a migration object to `db/migrations.ts` (never edit applied migrations), bump `latestSchemaVersion` implicitly via the array; update repos and shared DTOs. `node:sqlite` is synchronous — wrap multi-statement writes in `transaction(db, fn)`.
- **Path safety**: media routes only accept numeric ids. The direct file stream verifies the file path is inside a configured library root (`isPathInside`). Never introduce an API that takes raw filesystem paths for reading or writing.
- **Frontend**: style with Tailwind v4 utilities + component classes from `styles.css` (`.btn`, `.input`, `.card`, `.label`, `.chip`). Shared UI primitives live in `components/ui.tsx` (`Button`, `Input`, `Modal`, `ConfirmDialog`, `Popover`, `EmptyState`, `Spinner`, `StarRating`, …). Server state goes through `lib/queries.ts`; mutations call `api` then update/invalidate caches (`useInvalidateLibrary` or specific keys). Filters/sort live in the URL via `encodeVideoFilter`; never keep filter state only in component state.
- **TypeScript**: strict, `verbatimModuleSyntax` (use `import type`), `moduleResolution: bundler`; `@xmo/shared` is imported as source via workspace exports.
- Keep changes focused; no comments unless explaining non-obvious behavior; run typecheck, tests and Biome before committing.

## Cautions

- `apps/web/dist` and `apps/server/dist` are build outputs (git-ignored); the server serves the built web directory at `XMO_WEB_DIR`.
- `data/` and `videos/` are git-ignored. `data/` may contain a development catalog (seed tags/filters) — do not commit it; remove it to reset. `data/android-releases/` holds uploaded APKs.
- Existing databases auto-migrate to schema v3; the server seeds the owner account `admin` / `ruto` when `users` is empty (`XMO_AUTH_USER`/`XMO_AUTH_PASSWORD` override). The web UI shows the first-run setup screen only if the users table is empty (for example after deleting the seed account). Tests/helpers seed `admin`/`test-pass` and inject Basic auth unless a test creates them.
- Server tests and the E2E script need `ffmpeg`/`ffprobe` on PATH. The E2E script needs a running server and an installed Chromium-based browser.
- The default data dir is resolved from the workspace root (found by walking up to the `package.json` with `workspaces`), not from the process cwd — this keeps `npm run dev -w @xmo/server` and `npm start` pointing at the same `data/`.
- The Docker image's Debian ffmpeg (5.x) differs from a typical host ffmpeg (9.x); media flags used must remain compatible with both (verified for remux, sprites, thumbnails and HLS).
- `PLAN.md` documents intent, stack rationale, phases and what is deferred; update its implementation status rather than rewriting the plan history.
