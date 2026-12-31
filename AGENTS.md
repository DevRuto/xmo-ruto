# AGENTS.md — workspace

This repo is a workspace for self-contained web apps, each in its own sibling folder at the root.

## Structure

- `webapp` — the xmo-ruto self-hosted video library ("replay deck" identity: warm graphite + amber, Bricolage Grotesque + JetBrains Mono; Node/TypeScript API + React SPA). Read `webapp/AGENTS.md` for architecture, commands, conventions and cautions; run all app commands from `webapp/`.
- `androidapp` — native Android companion for the webapp (Kotlin + Jetpack Compose + Media3 ExoPlayer) pairing with the webapp REST API for Deck, Library, Collections, playback, markers and jobs. Read `androidapp/AGENTS.md` for layout, build commands, conventions and API-contract cautions; run all commands from `androidapp/` with the Gradle wrapper (`.\gradlew.bat` on Windows).
- Additional apps live beside them as sibling folders at the repo root (for example `purple/` or `app2/`), each with its own tooling, scripts, tests, docs and visual theme.
- Root-level files are limited to workspace docs (this file, `README.md`) and `.gitignore`; git history covers the whole workspace.

## Rules for adding or changing apps

1. Keep apps independent: no cross-app imports, no shared `node_modules/`, no writing into another app's `data/` or `videos/`. Share code by copying or by an explicit published package, not by reaching across folders.
2. An app's runtime state (`data/`, `videos/`, `.env*`, build output) stays out of git — the root `.gitignore` covers `node_modules/`, `dist/`, `data/`, `videos/`, `screenshots/`, `coverage/`; the Android app's own `.gitignore` covers Gradle state (`build/`, `.gradle/`, `.kotlin/`, `local.properties`).
3. Every app needs a `README.md` (setup, scripts, env vars, Docker) and an `AGENTS.md` (layout, conventions, test commands). Add a row for the app in the root `README.md` and list it here.
4. Run commands inside the project folder, e.g. `cd webapp && npm install && npm run dev` for development (`:8420` API, `:5173` Vite), or `npm run build && npm start` for the production bundle on `:8420`. Run the app's tests, typecheck and lint before committing: `npm test`, `npm run typecheck`, `npm run lint` (and `npm run e2e` with the server running). For the Android app: `cd androidapp` and run `.\gradlew.bat testDebugUnitTest lintDebug assembleDebug` (set `JAVA_HOME` to Android Studio's JBR and `ANDROID_HOME` to the Android SDK if needed).
5. Keep the workspace root free of app-specific config and dependencies; do not turn the root into an npm workspace — each app owns its own workspace/tooling.
6. Agents own versioning for the webapp and the Android app: when a change warrants a release, pick and apply the version yourself in the same change (locations and bump rules are in each app's `AGENTS.md`) — never ask the user for a version number.

## Production deployment

- Production webapp: `https://xmo.ruto.sh` (Docker Compose `webapp/docker-compose.prod.yml`). Run `deploy.sh` on the production host to `git pull --ff-only` and rebuild/restart the container (`ssh ruto@ssh.ruto.sh`). Agents must not use SSH/SCP; SFTP (`SFTP_HOST`, `SFTP_PORT`, `SFTP_USER`, `SFTP_PASS` in the git-ignored root `.env`) is allowed. Interact with prod via `https://xmo.ruto.sh` API otherwise.
- Production media mounts: `/media/library` inside the container is the **Backblaze B2** mount (host `/home/apps/media-b2/media/private`), while `/media/misaka` is **local storage on the server** (host `/home/apps/media/private`, `XMO_MISAKA_DIR=/media/misaka`). "Move to Misaka" copies from B2 to the local server folder and deletes the B2 copy after verifying it; `/api/misaka/overview` and `/api/misaka/check` report progress and recovery checks.
- Production credentials live in the git-ignored root `.env` (`PROD_XMO`, `PROD_API_KEY`). Never commit `.env` or print the key.
- Android releases for prod must always be the release-signed APK built with `.\gradlew.bat assembleRelease` (`app/build/outputs/apk/release/app-release.apk`, signed with the prod keystore in `androidapp/keystore.properties` / `release-keystore.jks`). Never publish the debug APK (`app-debug.apk`) — its signature differs from the installed prod app and updates fail with `INSTALL_FAILED_UPDATE_INCOMPATIBLE`.
- Publish Android releases through the production webapp's **Settings → Android app releases** upload (choose the release APK), or from the CLI with `PROD_API_KEY` loaded from the git-ignored root `.env` (`PROD_XMO`, `PROD_API_KEY`). From `webapp/`: `$env:XMO_API_KEY = $PROD_API_KEY; npm run publish:android -- --url $PROD_XMO --apk ..\androidapp\app\build\outputs\apk\release\app-release.apk --notes "<notes>"`. Never commit `.env` or print the key. Publishing an APK does not restart the server.
- The production API itself is the APK upload point: `POST https://xmo.ruto.sh/api/android/releases` accepts multipart form data (`apk` file, `versionCode`, `versionName`, `notes`) authenticated with `X-API-Key: <PROD_API_KEY>` (or `Authorization: Bearer <PROD_API_KEY>`); `GET /api/android/releases/latest` is the manifest the Android updater polls. `npm run publish:android` uses this same endpoint, so deploying an Android release only needs the prod API key (and a higher `versionCode` than the latest published release) — no SSH/webapp deploy is required for an APK-only release.
