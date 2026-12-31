import type { JobDto } from "@xmo/shared";
import { type Db, nowIso } from "../db/database";
import { createJobRow, getJobRow, listJobRows, updateJobRow } from "../db/misc";
import type { Logger } from "../log";
import type { EventBus } from "./bus";

export class AbortError extends Error {
  constructor() {
    super("Aborted");
    this.name = "AbortError";
  }
}

export interface JobContext {
  job: JobDto;
  signal: AbortSignal;
  progress(progress: number, message?: string): void;
  throwIfAborted(): void;
}

export type JobHandler = (ctx: JobContext, params: any) => Promise<void>;

export interface JobQueueOptions {
  concurrency?: number;
}

export class JobQueue {
  private handlers = new Map<string, JobHandler>();
  private queue: { id: number; type: string; params: any }[] = [];
  private running = new Map<number, { type: string; controller: AbortController }>();
  private concurrency: number;
  private idleWaiters: (() => void)[] = [];

  constructor(
    private db: Db,
    private bus: EventBus,
    private logger: Logger,
    options: JobQueueOptions = {},
  ) {
    const requested = Math.floor(options.concurrency ?? 2);
    this.concurrency = Math.max(1, Math.min(16, Number.isFinite(requested) ? requested : 2));
  }

  register(type: string, handler: JobHandler): this {
    this.handlers.set(type, handler);
    return this;
  }

  enqueue(type: string, params?: unknown): JobDto {
    if (!this.handlers.has(type)) throw new Error(`Unknown job type: ${type}`);
    const job = createJobRow(this.db, type, params);
    this.queue.push({ id: job.id, type, params });
    this.publish(job.id);
    this.pump();
    return job;
  }

  activeJobs(): JobDto[] {
    return [...this.running.keys()]
      .sort((a, b) => a - b)
      .map((id) => getJobRow(this.db, id))
      .filter((job): job is JobDto => Boolean(job));
  }

  activeJob(): JobDto | null {
    return this.activeJobs()[0] ?? null;
  }

  cancel(id: number): boolean {
    const idx = this.queue.findIndex((item) => item.id === id);
    if (idx >= 0) {
      this.queue.splice(idx, 1);
      updateJobRow(this.db, id, {
        status: "cancelled",
        finishedAt: nowIso(),
        message: "Cancelled",
      });
      this.publish(id);
      this.resolveIdle();
      return true;
    }
    const running = this.running.get(id);
    if (running) {
      running.controller.abort();
      return true;
    }
    return false;
  }

  list(limit = 20): JobDto[] {
    return listJobRows(this.db, limit);
  }

  get(id: number): JobDto | null {
    return getJobRow(this.db, id);
  }

  idle(): Promise<void> {
    if (this.running.size === 0 && this.queue.length === 0) return Promise.resolve();
    return new Promise((resolve) => {
      this.idleWaiters.push(resolve);
    });
  }

  private publish(id: number) {
    const job = getJobRow(this.db, id);
    if (!job) return;
    const terminal = job.status === "done" || job.status === "error" || job.status === "cancelled";
    this.bus.publish({ type: terminal ? "job.done" : "job", job, jobId: id });
  }

  private resolveIdle() {
    if (this.running.size > 0 || this.queue.length > 0) return;
    const waiters = this.idleWaiters.splice(0);
    for (const waiter of waiters) waiter();
  }

  private pump(): void {
    while (this.running.size < this.concurrency) {
      const runningTypes = new Set([...this.running.values()].map((entry) => entry.type));
      const idx = this.queue.findIndex((item) => !runningTypes.has(item.type));
      if (idx < 0) break;
      const [item] = this.queue.splice(idx, 1);
      if (!item) break;
      const controller = new AbortController();
      this.running.set(item.id, { type: item.type, controller });
      void this.runItem(item, controller);
    }
    this.resolveIdle();
  }

  private async runItem(
    item: { id: number; type: string; params: any },
    controller: AbortController,
  ): Promise<void> {
    const handler = this.handlers.get(item.type);
    updateJobRow(this.db, item.id, {
      status: "running",
      startedAt: nowIso(),
      progress: 0,
      message: "Starting…",
      error: null,
    });
    this.publish(item.id);

    let lastEmit = 0;
    let lastMessage = "Starting…";
    const ctx: JobContext = {
      job: getJobRow(this.db, item.id)!,
      signal: controller.signal,
      throwIfAborted: () => {
        if (controller.signal.aborted) throw new AbortError();
      },
      progress: (progress, message) => {
        const now = Date.now();
        const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
        const msg = message ?? lastMessage;
        if (now - lastEmit < 120 && clamped < 1 && msg === lastMessage) return;
        lastEmit = now;
        lastMessage = msg;
        updateJobRow(this.db, item.id, { progress: clamped, message: msg });
        this.publish(item.id);
      },
    };

    try {
      if (!handler) throw new Error(`Unknown job type: ${item.type}`);
      await handler(ctx, item.params);
      ctx.throwIfAborted();
      updateJobRow(this.db, item.id, {
        status: "done",
        progress: 1,
        message: lastMessage && lastMessage !== "Starting…" ? `Done — ${lastMessage}` : "Done",
        finishedAt: nowIso(),
      });
    } catch (err: any) {
      if (err instanceof AbortError || controller.signal.aborted) {
        updateJobRow(this.db, item.id, {
          status: "cancelled",
          message: "Cancelled",
          finishedAt: nowIso(),
        });
      } else {
        this.logger.error(`job ${item.id} (${item.type}) failed:`, err?.message ?? err);
        updateJobRow(this.db, item.id, {
          status: "error",
          error: String(err?.message ?? err).slice(0, 2000),
          message: "Failed",
          finishedAt: nowIso(),
        });
      }
    } finally {
      this.running.delete(item.id);
      this.publish(item.id);
      this.pump();
    }
  }
}
