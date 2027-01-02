import { createHash } from "node:crypto";
import type { UserDto } from "@xmo/shared";
import type { Context, MiddlewareHandler } from "hono";
import type { AppContext } from "./bootstrap";
import { findApiKey, getSession, getUserAuthRecord, verifyCredentialsAsync } from "./db/auth";
import { httpError } from "./routes/helpers";

export const SESSION_COOKIE = "xmo_session";
const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;
const BASIC_CACHE_TTL_MS = 5 * 60 * 1000;

interface BasicCacheEntry {
  user: UserDto;
  passwordHash: string;
  expiresAt: number;
}

const basicAuthCache = new Map<string, BasicCacheEntry>();

function basicCacheKey(username: string, password: string): string {
  return createHash("sha256").update(`${username}:${password}`).digest("hex");
}

export type AuthKind = "session" | "basic" | "apiKey";

export interface AuthContext {
  user: UserDto;
  kind: AuthKind;
  sessionId?: number;
  apiKeyId?: number;
}

const PUBLIC_PATHS = new Set([
  "/api/health",
  "/api/auth/status",
  "/api/auth/setup",
  "/api/auth/login",
  "/api/auth/logout",
]);

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) {
      try {
        out[name] = decodeURIComponent(value);
      } catch {
        out[name] = value;
      }
    }
  }
  return out;
}

export function readSessionToken(c: Context): string | null {
  const token = parseCookies(c.req.header("cookie") ?? null)[SESSION_COOKIE];
  return token && token.length > 0 ? token : null;
}

export async function resolveAuth(ctx: AppContext, c: Context): Promise<AuthContext | null> {
  const authorization = c.req.header("authorization");
  if (authorization) {
    const bearer = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    if (bearer?.[1]) {
      const found = findApiKey(ctx.db, bearer[1].trim());
      return found ? { user: found.user, kind: "apiKey", apiKeyId: found.keyId } : null;
    }
    const basic = /^Basic\s+(.+)$/i.exec(authorization.trim());
    if (basic?.[1]) {
      let decoded = "";
      try {
        decoded = Buffer.from(basic[1].trim(), "base64").toString("utf8");
      } catch {
        return null;
      }
      const index = decoded.indexOf(":");
      if (index < 0) return null;
      const username = decoded.slice(0, index);
      const password = decoded.slice(index + 1);
      const cacheKey = basicCacheKey(username, password);
      const cached = basicAuthCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        const current = getUserAuthRecord(ctx.db, username);
        if (current && current.passwordHash === cached.passwordHash) {
          return { user: cached.user, kind: "basic" };
        }
        basicAuthCache.delete(cacheKey);
      }
      const record = getUserAuthRecord(ctx.db, username);
      if (!record || !(await verifyCredentialsAsync(ctx.db, username, password))) return null;
      if (basicAuthCache.size >= 128) basicAuthCache.clear();
      basicAuthCache.set(cacheKey, {
        user: record.user,
        passwordHash: record.passwordHash,
        expiresAt: Date.now() + BASIC_CACHE_TTL_MS,
      });
      return { user: record.user, kind: "basic" };
    }
    return null;
  }

  const apiKey = c.req.header("x-api-key");
  if (apiKey) {
    const found = findApiKey(ctx.db, apiKey.trim());
    return found ? { user: found.user, kind: "apiKey", apiKeyId: found.keyId } : null;
  }

  const token = readSessionToken(c);
  if (token) {
    const session = getSession(ctx.db, token);
    if (session) return { user: session.user, kind: "session", sessionId: session.sessionId };
  }
  return null;
}

export function createAuthMiddleware(ctx: AppContext): MiddlewareHandler {
  return async (c, next) => {
    if (!c.req.path.startsWith("/api/")) return next();
    const auth = await resolveAuth(ctx, c);
    if (auth) c.set("auth" as never, auth as never);
    if (PUBLIC_PATHS.has(c.req.path)) return next();
    if (!auth) throw httpError(401, "Authentication required");
    await next();
  };
}

export function getAuth(c: Context): AuthContext {
  const auth = c.get("auth" as never) as AuthContext | undefined;
  if (!auth) throw httpError(401, "Authentication required");
  return auth;
}

export function optionalAuth(c: Context): AuthContext | null {
  return (c.get("auth" as never) as AuthContext | undefined) ?? null;
}

export function requireAccountAuth(c: Context): AuthContext {
  const auth = getAuth(c);
  if (auth.kind === "apiKey") {
    throw httpError(403, "API keys cannot manage account settings or API keys");
  }
  return auth;
}

export function setSessionCookie(c: Context, token: string): void {
  c.header(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SEC}`,
    { append: true },
  );
}

export function clearSessionCookie(c: Context): void {
  c.header("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`, {
    append: true,
  });
}
