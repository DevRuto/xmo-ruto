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
    const err: Buffer[] = [];
    let outBytes = 0;
    let errText = "";
    let timer: NodeJS.Timeout | undefined;

    if (opts.timeoutMs) {
      timer = setTimeout(() => {
        child.kill();
        finish(() => reject(new Error(`${cmd} timed out after ${opts.timeoutMs}ms`)));
      }, opts.timeoutMs);
    }

    child.stdout?.on("data", (chunk: Buffer) => {
      outBytes += chunk.length;
      if (opts.maxStdoutBytes && outBytes > opts.maxStdoutBytes) {
        child.kill();
        finish(() => reject(new Error(`${cmd} produced too much output`)));
        return;
      }
      out.push(chunk);
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      err.push(chunk);
      const text = Buffer.concat(err).toString("utf8");
      errText = text.length > 200_000 ? text.slice(-200_000) : text;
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

export async function checkTool(cmdPath: string): Promise<ToolInfo> {
  try {
    const result = await runCommand(cmdPath, ["-version"], {
      timeoutMs: 10_000,
      maxStdoutBytes: 1_000_000,
    });
    if (result.code !== 0) return { available: false, version: null };
    const firstLine = result.stdout.toString("utf8").split(/\r?\n/)[0]?.trim() ?? "";
    return { available: true, version: firstLine || null };
  } catch {
    return { available: false, version: null };
  }
}
