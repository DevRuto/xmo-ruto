import fs from "node:fs";
import { type AppConfig, dataPaths, type MediaEnv, mediaEnv } from "./config";
import { ensureInitialUser } from "./db/auth";
import { type Db, openDatabase } from "./db/database";
import { migrate } from "./db/migrations";
import { ensureMisakaRoot, listVideoIdsNeedingIngest, markInterruptedJobs } from "./db/misc";
import { normalizeHentaiShowTitles } from "./db/shows";
import { removeHentaiCreators } from "./db/taxonomy";
import { EventBus } from "./jobs/bus";
import { registerJobHandlers } from "./jobs/handlers";
import { JobQueue } from "./jobs/queue";
import { createLogger, type Logger } from "./log";
import { recoverMisakaState } from "./media/misaka";

export interface AppContext {
  db: Db;
  config: AppConfig;
  env: MediaEnv;
  bus: EventBus;
  jobs: JobQueue;
  log: Logger;
  onRootsChanged?: () => void;
  onSettingsChanged?: () => void;
  close(): void;
}

export async function bootstrap(config: AppConfig, logger?: Logger): Promise<AppContext> {
  const log = logger ?? createLogger("server");
  for (const dir of [
    config.dataDir,
    dataPaths.thumbs(config.dataDir),
    dataPaths.sprites(config.dataDir),
    dataPaths.hls(config.dataDir),
    dataPaths.trash(config.dataDir),
    dataPaths.tmp(config.dataDir),
    dataPaths.uploads(config.dataDir),
    dataPaths.androidReleases(config.dataDir),
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = openDatabase(dataPaths.db(config.dataDir));
  migrate(db);
  normalizeHentaiShowTitles(db);
  removeHentaiCreators(db);
  ensureInitialUser(db, config.initialUser);
  if (config.misakaDir) {
    fs.mkdirSync(config.misakaDir, { recursive: true });
    ensureMisakaRoot(db, config.misakaDir);
  }

  const env = mediaEnv(config);
  const bus = new EventBus();
  const jobs = new JobQueue(db, bus, log, {
    concurrency: Math.max(config.jobConcurrency, config.misakaConcurrency),
    typeConcurrency: { "move-misaka": config.misakaConcurrency },
  });
  registerJobHandlers({ db, config, env, log, jobs, bus });
  markInterruptedJobs(db);
  await recoverMisakaState({ db, config, log }, { reason: "startup" });
  const ingestIds = listVideoIdsNeedingIngest(db);
  if (ingestIds.length > 0) jobs.enqueue("ingest", { videoIds: ingestIds });

  return {
    db,
    config,
    env,
    bus,
    jobs,
    log,
    close: () => {
      try {
        db.close();
      } catch {
        // already closed
      }
    },
  };
}
