# xmo-ruto workspace

Multi-app workspace. Each app lives in its own self-contained folder under `apps/` with its own `package.json`, lockfile, dependencies, runtime data and docs, so apps can evolve independently.

| App | Folder | Summary |
| --- | --- | --- |
| **xmo-ruto** | [`apps/xmo-ruto`](apps/xmo-ruto) | Self-hosted video library with browser playback, scrub previews, tags/filters and saved filters. "Replay deck" identity (warm graphite + amber, Bricolage Grotesque + JetBrains Mono). |

## Working on an app

```powershell
cd apps/xmo-ruto
npm install
npm run dev        # API on :8420 + Vite on :5173 (or: npm run build && npm start on :8420)
```

- Features, Docker usage and environment variables: [`apps/xmo-ruto/README.md`](apps/xmo-ruto/README.md)
- Architecture, commands, conventions and cautions: [`apps/xmo-ruto/AGENTS.md`](apps/xmo-ruto/AGENTS.md)
- Design plan and implementation status: [`apps/xmo-ruto/PLAN.md`](apps/xmo-ruto/PLAN.md)

## Adding another app

Create a sibling folder, e.g. `apps/<app-name>/`, with its own `package.json`, scripts, tests, docs and theme. Keep each app independent — do not share or modify another app's `node_modules/`, `data/` or `videos/`. Update the table above and the workspace notes in [`AGENTS.md`](AGENTS.md) when a new app is added.
