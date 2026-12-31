import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { ApiKeyCreatedDto, ApiKeyDto, UserDto } from "@xmo/shared";
import { type Db, nowIso } from "./database";

const SESSION_TTL_DAYS = 30;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  try {
    const salt = Buffer.from(parts[1]!, "hex");
    const expected = Buffer.from(parts[2]!, "hex");
    const actual = scryptSync(password, salt, expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function rowToUser(row: any): UserDto {
  return {
    id: Number(row.id),
    username: row.username,
    createdAt: row.created_at,
  };
}

export function countUsers(db: Db): number {
  return Number((db.prepare("SELECT COUNT(*) AS c FROM users").get() as any).c ?? 0);
}

export function getUserByUsername(db: Db, username: string): UserDto | null {
  const row = db.prepare("SELECT * FROM users WHERE username = ?").get(username) as any;
  return row ? rowToUser(row) : null;
}

export function createUser(db: Db, username: string, password: string): UserDto {
  const now = nowIso();
  const result = db
    .prepare(
      "INSERT INTO users(username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)",
    )
    .run(username, hashPassword(password), now, now);
  return rowToUser(
    db.prepare("SELECT * FROM users WHERE id = ?").get(Number(result.lastInsertRowid)),
  );
}

export function verifyCredentials(db: Db, username: string, password: string): UserDto | null {
  const row = db.prepare("SELECT * FROM users WHERE username = ?").get(username) as any;
  if (!row) return null;
  if (!verifyPassword(password, String(row.password_hash))) return null;
  return rowToUser(row);
}

export function getUserAuthRecord(
  db: Db,
  username: string,
): { user: UserDto; passwordHash: string } | null {
  const row = db.prepare("SELECT * FROM users WHERE username = ?").get(username) as any;
  if (!row) return null;
  return { user: rowToUser(row), passwordHash: String(row.password_hash) };
}

export function updateUserPassword(db: Db, userId: number, password: string): void {
  db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(
    hashPassword(password),
    nowIso(),
    userId,
  );
}

export function ensureInitialUser(
  db: Db,
  initial: { username: string; password: string } | null,
): void {
  if (!initial || countUsers(db) > 0) return;
  try {
    createUser(db, initial.username, initial.password);
  } catch {
    // Another process created the account first.
  }
}

export function createSession(db: Db, userId: number): { token: string; expiresAt: string } {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  db.prepare(
    "INSERT INTO sessions(user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?)",
  ).run(userId, sha256Hex(token), now.toISOString(), expires.toISOString());
  return { token, expiresAt: expires.toISOString() };
}

export function getSession(db: Db, token: string): { user: UserDto; sessionId: number } | null {
  const tokenHash = sha256Hex(token);
  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at, u.*
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as any;
  if (!row) return null;
  if (String(row.expires_at) <= nowIso()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(Number(row.session_id));
    return null;
  }
  return { user: rowToUser(row), sessionId: Number(row.session_id) };
}

export function deleteSessionByToken(db: Db, token: string): void {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256Hex(token));
}

export function deleteOtherSessions(db: Db, userId: number, keepSessionId?: number): void {
  if (keepSessionId !== undefined) {
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?").run(userId, keepSessionId);
  } else {
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  }
}

function rowToApiKey(row: any): ApiKeyDto {
  return {
    id: Number(row.id),
    name: row.name,
    keyPrefix: row.key_prefix,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at ?? null,
  };
}

export function listApiKeys(db: Db, userId: number): ApiKeyDto[] {
  const rows = db
    .prepare("SELECT * FROM api_keys WHERE user_id = ? ORDER BY created_at DESC, id DESC")
    .all(userId) as any[];
  return rows.map(rowToApiKey);
}

export function createApiKey(db: Db, userId: number, name: string): ApiKeyCreatedDto {
  const key = `xmo_${randomBytes(24).toString("base64url")}`;
  const prefix = key.slice(0, 12);
  const now = nowIso();
  const result = db
    .prepare(
      "INSERT INTO api_keys(user_id, name, key_prefix, key_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(userId, name, prefix, sha256Hex(key), now);
  const row = db
    .prepare("SELECT * FROM api_keys WHERE id = ?")
    .get(Number(result.lastInsertRowid)) as any;
  return { ...rowToApiKey(row), key };
}

export function deleteApiKey(db: Db, userId: number, id: number): boolean {
  const result = db.prepare("DELETE FROM api_keys WHERE id = ? AND user_id = ?").run(id, userId);
  return Number(result.changes) > 0;
}

export function findApiKey(db: Db, token: string): { user: UserDto; keyId: number } | null {
  const row = db
    .prepare(
      `SELECT k.id AS key_id, u.*
       FROM api_keys k JOIN users u ON u.id = k.user_id
       WHERE k.key_hash = ?`,
    )
    .get(sha256Hex(token)) as any;
  if (!row) return null;
  const keyId = Number(row.key_id);
  db.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(nowIso(), keyId);
  return { user: rowToUser(row), keyId };
}
