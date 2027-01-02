import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ZodType } from "zod";

const MAX_JSON_BODY_BYTES = 1024 * 1024;

export function httpError(status: number, message: string): HTTPException {
  return new HTTPException(status as any, { message });
}

export const badRequest = (message: string) => httpError(400, message);
export const notFound = (message = "Not found") => httpError(404, message);
export const conflict = (message: string) => httpError(409, message);

export function idParam(c: Context, name = "id"): number {
  const raw = c.req.param(name);
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`Invalid ${name}`);
  return n;
}

async function readBodyText(c: Context, maxBytes: number): Promise<string> {
  const contentLength = c.req.header("content-length");
  if (contentLength !== undefined) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw httpError(413, "Request body is too large");
    }
  }
  const body = c.req.raw.body;
  if (!body) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        throw httpError(413, "Request body is too large");
      }
      chunks.push(value);
    }
  } catch (err) {
    if (err instanceof HTTPException) throw err;
    throw badRequest("Could not read request body");
  }
  if (!chunks.length) return "";
  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export async function jsonBody<T>(
  c: Context,
  schema: ZodType<T>,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<T> {
  const text = await readBodyText(c, maxBytes);
  let raw: unknown = {};
  if (text.trim().length > 0) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw badRequest("Invalid JSON body");
    }
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path?.join(".") || "body";
    throw badRequest(`${path}: ${issue?.message ?? "invalid value"}`);
  }
  return parsed.data;
}

export function isUniqueError(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

export function isForeignKeyError(err: unknown): boolean {
  return err instanceof Error && /FOREIGN KEY constraint failed/i.test(err.message);
}
