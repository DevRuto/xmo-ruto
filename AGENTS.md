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

- Production webapp: `https://xmo.ruto.sh` (Docker Compose `webapp/docker-compose.prod.yml`). Run `deploy.sh` on the production host to `git pull --ff-only` and rebuild/restart the container (`ssh ruto@ssh.ruto.sh`).
- Production credentials live in the git-ignored root `.env` (`PROD_XMO`, `PROD_API_KEY`). Never commit `.env` or print the key.
- Android releases for prod are published through the production webapp's **Settings → Android app releases** upload (or `POST /api/android/releases` with `PROD_API_KEY`). From the CLI, load `.env` and run from `webapp/`: `npm run publish:android -- --url $env:PROD_XMO --key $env:PROD_API_KEY --notes "<notes>"` after building the APK with a bumped `versionCode`/`versionName`. Publishing an APK does not restart the server.
