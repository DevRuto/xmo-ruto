import { spawn } from "node:child_process";

export interface RunResult {
  code: number | null;
  stdout: Buffer;
  stderr: string;
}

export interface RunOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  maxStdoutBytes?: number;
}

export function runCommand(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn();
    };

    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(cmd, args, {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        signal: opts.signal,
      });
    } catch (err) {
      reject(err);
      return;
    }

    const out: Buffer[] = [];
    let outBytes = 0;
    let errText = "";
    let timer: NodeJS.Timeout | undefined;
    const maxStdoutBytes = opts.maxStdoutBytes ?? 32 * 1024 * 1024;
    const maxStderrChars = 200_000;

    if (opts.timeoutMs) {
      timer = setTimeout(() => {
        child.kill();
        finish(() => reject(new Error(`${cmd} timed out after ${opts.timeoutMs}ms`)));
      }, opts.timeoutMs);
    }

    child.stdout?.on("data", (chunk: Buffer) => {
      outBytes += chunk.length;
      if (outBytes > maxStdoutBytes) {
        child.kill();
        finish(() => reject(new Error(`${cmd} produced too much output`)));
        return;
      }
      out.push(chunk);
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      errText += chunk.toString("utf8");
      if (errText.length > maxStderrChars) errText = errText.slice(-maxStderrChars);
    });

    child.on("error", (error) => {
      finish(() => reject(error));
    });

    child.on("close", (code) => {
      finish(() => resolve({ code, stdout: Buffer.concat(out), stderr: errText }));
    });
  });
}

export async function runChecked(
  cmd: string,
  args: string[],
  opts: RunOptions = {},
): Promise<RunResult> {
  const result = await runCommand(cmd, args, opts);
  if (result.code !== 0) {
    const detail = result.stderr.trim().slice(-800) || `exit code ${result.code}`;
    throw new Error(`${cmd} failed: ${detail}`);
  }
  return result;
}

export interface ToolInfo {
  available: boolean;
  version: string | null;
}

const TOOL_CACHE_MS = { ok: 5 * 60_000, failed: 15_000 };
const toolCache = new Map<string, { info: ToolInfo; expiresAt: number }>();
const toolInflight = new Map<string, Promise<ToolInfo>>();

export async function checkTool(cmdPath: string): Promise<ToolInfo> {
  const now = Date.now();
  const cached = toolCache.get(cmdPath);
  if (cached && cached.expiresAt > now) return cached.info;
  const pending = toolInflight.get(cmdPath);
  if (pending) return pending;
  const run = (async (): Promise<ToolInfo> => {
    let info: ToolInfo = { available: false, version: null };
    try {
      const result = await runCommand(cmdPath, ["-version"], {
        timeoutMs: 10_000,
        maxStdoutBytes: 1_000_000,
      });
      if (result.code === 0) {
        const firstLine = result.stdout.toString("utf8").split(/\r?\n/)[0]?.trim() ?? "";
        info = { available: true, version: firstLine || null };
      }
    } catch {
      info = { available: false, version: null };
    }
    toolCache.set(cmdPath, {
      info,
      expiresAt: Date.now() + (info.available ? TOOL_CACHE_MS.ok : TOOL_CACHE_MS.failed),
    });
    return info;
  })();
  toolInflight.set(cmdPath, run);
  try {
    return await run;
  } finally {
    toolInflight.delete(cmdPath);
  }
}
