import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ZodType } from "zod";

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

export async function jsonBody<T>(c: Context, schema: ZodType<T>): Promise<T> {
  let text = "";
  try {
    text = await c.req.text();
  } catch {
    throw badRequest("Could not read request body");
  }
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
