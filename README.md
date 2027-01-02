# xmo-ruto workspace

Workspace for the **xmo-ruto** video library web app, its Android companion and any sibling apps added later. Each project is a self-contained folder at the repo root with its own tooling, dependencies, runtime data and docs.

| Project | Folder | Summary |
| --- | --- | --- |
| **webapp** (xmo-ruto) | [`webapp`](webapp) | Self-hosted video library with browser playback (including embedded subtitle tracks), scrub previews, filename regex mapping, a review queue for new files, tags/filters and saved filters. "Replay deck" identity (warm graphite + amber, Bricolage Grotesque + JetBrains Mono). |
| **androidapp** (xmo-ruto for Android) | [`androidapp`](androidapp) | Native Android companion (Kotlin + Jetpack Compose + Media3 ExoPlayer) that pairs with a running webapp and uses the same catalog: Deck, Library search/filters/saved filters, Collections, direct/HLS playback with resume sync and embedded subtitles, markers, ratings and library jobs. |

## Working on the webapp

```powershell
cd webapp
npm install
npm run dev        # API on :8420 + Vite on :5173 (or: npm run build && npm start on :8420)
```

- Features, Docker usage and environment variables: [`webapp/README.md`](webapp/README.md)
- Architecture, commands, conventions and cautions: [`webapp/AGENTS.md`](webapp/AGENTS.md)
- Design plan and implementation status: [`webapp/PLAN.md`](webapp/PLAN.md)

## Working on the Android app

The Android app pairs with a running webapp over its REST API. Start the webapp first, then build and install the app:

```powershell
cd androidapp
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"   # if not already set
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"             # or use local.properties
.\gradlew.bat assembleDebug
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

- On the Android emulator pair with the prefilled `http://10.0.2.2:8420`.
- On a physical device bind the webapp with `XMO_HOST=0.0.0.0`, allow port 8420 through the firewall, and enter `http://<computer-LAN-IP>:8420`.
- Setup, commands, API contract notes and limits: [`androidapp/README.md`](androidapp/README.md)
- Architecture, conventions, cautions and test checklist: [`androidapp/AGENTS.md`](androidapp/AGENTS.md)

## Adding another app

Create a sibling folder at the repo root (not inside `webapp` or `androidapp`), e.g. `purple/` or `app2/`, with its own tooling, scripts, tests, docs and theme. Keep each app independent — do not share or modify another app's dependencies, `data/` or `videos/`. Update the table above and the workspace notes in [`AGENTS.md`](AGENTS.md) when a new app is added.
