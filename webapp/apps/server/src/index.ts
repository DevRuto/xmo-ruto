import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { bootstrap } from "./bootstrap";
import { loadConfig } from "./config";
import { stopAllTranscodeGenerations } from "./media/hls";
import { LibraryWatcher } from "./scanner/watcher";

process.env.UV_THREADPOOL_SIZE ??= "32";

const config = loadConfig();
const ctx = await bootstrap(config);
const app = createApp(ctx);

const watcher = new LibraryWatcher({ db: ctx.db, jobs: ctx.jobs, log: ctx.log });
ctx.onRootsChanged = () => watcher.refresh();
ctx.onSettingsChanged = () => watcher.refresh();

const server = serve(
  {
    fetch: app.fetch,
    hostname: config.host,
    port: config.port,
  },
  (info) => {
    ctx.log.info(`xmo-ruto listening on http://${config.host}:${info.port}`);
    ctx.log.info(`data dir: ${config.dataDir}`);
    watcher.refresh();
  },
);

let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  ctx.log.info("shutting down…");
  stopAllTranscodeGenerations();
  await watcher.close().catch(() => {});
  server.close(() => {
    ctx.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
