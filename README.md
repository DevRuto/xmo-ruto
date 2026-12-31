# xmo-ruto workspace

Workspace for the **xmo-ruto** video library web app and any sibling apps added later. Each project is a self-contained folder at the repo root with its own `package.json`, lockfile, dependencies, runtime data and docs.

| Project | Folder | Summary |
| --- | --- | --- |
| **webapp** (xmo-ruto) | [`webapp`](webapp) | Self-hosted video library with browser playback, scrub previews, filename regex mapping, a review queue for new files, tags/filters and saved filters. "Replay deck" identity (warm graphite + amber, Bricolage Grotesque + JetBrains Mono). |

## Working on the webapp

```powershell
cd webapp
npm install
npm run dev        # API on :8420 + Vite on :5173 (or: npm run build && npm start on :8420)
```

- Features, Docker usage and environment variables: [`webapp/README.md`](webapp/README.md)
- Architecture, commands, conventions and cautions: [`webapp/AGENTS.md`](webapp/AGENTS.md)
- Design plan and implementation status: [`webapp/PLAN.md`](webapp/PLAN.md)

## Adding another app

Create a sibling folder at the repo root (not inside `webapp`), e.g. `purple/` or `app2/`, with its own `package.json`, scripts, tests, docs and theme. Keep each app independent — do not share or modify another app's `node_modules/`, `data/` or `videos/`. Update the table above and the workspace notes in [`AGENTS.md`](AGENTS.md) when a new app is added.
