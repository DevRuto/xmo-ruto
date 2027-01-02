import type { AuthStatusDto } from "@xmo/shared";
import type { Hono } from "hono";
import { z } from "zod";
import {
  clearSessionCookie,
  createAuthMiddleware,
  getAuth,
  optionalAuth,
  readSessionToken,
  requireAccountAuth,
  setSessionCookie,
} from "../auth";
import type { AppContext } from "../bootstrap";
import {
  countUsers,
  createSession,
  createUserAsync,
  deleteOtherSessions,
  deleteSessionByToken,
  updateUserPasswordAsync,
  verifyCredentialsAsync,
} from "../db/auth";
import { conflict, httpError, jsonBody } from "./helpers";

const credentialsSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(200),
});

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(1).max(200),
});

export function registerAuthRoutes(app: Hono, ctx: AppContext): void {
  app.use("/api/*", createAuthMiddleware(ctx));

  app.get("/api/auth/status", (c) => {
    const setupRequired = countUsers(ctx.db) === 0;
    const auth = setupRequired ? null : optionalAuth(c);
    const status: AuthStatusDto = {
      setupRequired,
      authenticated: Boolean(auth),
      user: auth?.user ?? null,
      authType: auth?.kind ?? null,
    };
    c.header("Cache-Control", "no-store");
    return c.json(status);
  });

  app.post("/api/auth/setup", async (c) => {
    if (countUsers(ctx.db) > 0) {
      throw conflict("Setup already completed — sign in instead");
    }
    const body = await jsonBody(c, credentialsSchema);
    if (countUsers(ctx.db) > 0) throw conflict("Setup already completed — sign in instead");
    let user: Awaited<ReturnType<typeof createUserAsync>>;
    try {
      user = await createUserAsync(ctx.db, body.username, body.password);
    } catch (err) {
      if (countUsers(ctx.db) > 0) throw conflict("Setup already completed — sign in instead");
      throw err;
    }
    const session = createSession(ctx.db, user.id);
    setSessionCookie(c, session.token);
    c.header("Cache-Control", "no-store");
    return c.json({ user }, 201);
  });

  app.post("/api/auth/login", async (c) => {
    const body = await jsonBody(c, credentialsSchema);
    const user = await verifyCredentialsAsync(ctx.db, body.username, body.password);
    if (!user) throw httpError(401, "Invalid username or password");
    const session = createSession(ctx.db, user.id);
    setSessionCookie(c, session.token);
    c.header("Cache-Control", "no-store");
    return c.json({ user });
  });

  app.post("/api/auth/logout", (c) => {
    const token = readSessionToken(c);
    if (token) deleteSessionByToken(ctx.db, token);
    clearSessionCookie(c);
    return c.json({ ok: true });
  });

  app.get("/api/auth/me", (c) => {
    const auth = getAuth(c);
    return c.json({ user: auth.user, authType: auth.kind });
  });

  app.post("/api/auth/password", async (c) => {
    const auth = requireAccountAuth(c);
    const body = await jsonBody(c, passwordChangeSchema);
    const verified = await verifyCredentialsAsync(ctx.db, auth.user.username, body.currentPassword);
    if (!verified) throw httpError(400, "Current password is incorrect");
    await updateUserPasswordAsync(ctx.db, auth.user.id, body.newPassword);
    deleteOtherSessions(ctx.db, auth.user.id, auth.sessionId);
    return c.json({ ok: true });
  });
}
