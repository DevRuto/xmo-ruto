# AGENTS.md — workspace

This repo is a workspace for multiple self-contained web apps under `apps/`.

## Structure

- `apps/xmo-ruto` — self-hosted video library ("replay deck" identity: warm graphite + amber, Bricolage Grotesque + JetBrains Mono; Node/TypeScript API + React SPA). Read `apps/xmo-ruto/AGENTS.md` for architecture, commands, conventions and cautions; run all app commands from that folder.
- Future apps live beside it as `apps/<app-name>/`, each with its own `package.json`, lockfile, scripts, tests, docs and visual theme (for example a differently coloured sibling app).
- Root-level files are limited to workspace docs (this file, `README.md`) and `.gitignore`; git history covers the whole workspace.

## Rules for adding or changing apps

1. Keep apps independent: no cross-app imports, no shared `node_modules/`, no writing into another app's `data/` or `videos/`. Share code by copying or by an explicit published package, not by reaching across folders.
2. An app's runtime state (`data/`, `videos/`, `.env*`, build output) stays out of git — the root `.gitignore` already covers `node_modules/`, `dist/`, `data/`, `videos/`, `screenshots/`, `coverage/`.
3. Every app needs a `README.md` (setup, scripts, env vars, Docker) and an `AGENTS.md` (layout, conventions, test commands). Add a row for the app in the root `README.md` and list it here.
4. Run commands inside the app folder, e.g. `cd apps/xmo-ruto && npm install && npm run dev` for development (`:8420` API, `:5173` Vite), or `npm run build && npm start` for the production bundle on `:8420`. Run the app's tests, typecheck and lint before committing: `npm test`, `npm run typecheck`, `npm run lint` (and `npm run e2e` with the server running).
5. Keep the workspace root free of app-specific config and dependencies; do not turn the root into an npm workspace — each app owns its own workspace/tooling.
