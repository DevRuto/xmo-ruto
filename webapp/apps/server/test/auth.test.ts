import fs from "node:fs";
import type { AndroidReleaseDto, ApiKeyCreatedDto, AuthStatusDto, StatsDto } from "@xmo/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";
import { createTestEnv, type TestEnv } from "./helpers";

describe("default credentials", () => {
  it("defaults to admin/ruto when auth env vars are unset", () => {
    const config = loadConfig({}, process.cwd());
    expect(config.initialUser).toEqual({ username: "admin", password: "ruto" });
  });
});

describe("authentication, API keys and Android releases", () => {
  let env: TestEnv;

  beforeAll(async () => {
    env = await createTestEnv("xmo-auth-");
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("protects API routes and reports auth status", async () => {
    const publicHealth = await env.rawReq("/api/health");
    expect(publicHealth.status).toBe(200);

    const denied = await env.rawReq("/api/stats");
    expect(denied.status).toBe(401);
    expect(((await denied.json()) as { error: string }).error).toBe("Authentication required");

    const anonStatus = await env.rawReq("/api/auth/status");
    expect(anonStatus.status).toBe(200);
    const anon = (await anonStatus.json()) as AuthStatusDto;
    expect(anon.setupRequired).toBe(false);
    expect(anon.authenticated).toBe(false);

    const basicStatus = await env.req("/api/auth/status");
    const basic = (await basicStatus.json()) as AuthStatusDto;
    expect(basic.authenticated).toBe(true);
    expect(basic.user?.username).toBe("admin");
    expect(basic.authType).toBe("basic");

    const stats = await env.json<StatsDto>("/api/stats");
    expect(stats.videos).toBe(0);
  });

  it("logs in with a session cookie, logs out and changes the password", async () => {
    const bad = await env.rawReq("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "wrong" }),
    });
    expect(bad.status).toBe(401);

    const login = await env.rawReq("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "test-pass" }),
    });
    expect(login.status).toBe(200);
    const setCookie = login.headers.get("set-cookie") ?? "";
    const match = /xmo_session=([^;]+)/.exec(setCookie);
    expect(match?.[1]).toBeTruthy();
    const cookie = `xmo_session=${match![1]}`;

    const me = await env.rawReq("/api/auth/me", { headers: { cookie } });
    expect(me.status).toBe(200);
    expect(((await me.json()) as { user: { username: string } }).user.username).toBe("admin");

    const change = await env.rawReq("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ currentPassword: "test-pass", newPassword: "new-pass" }),
    });
    expect(change.status).toBe(200);

    const oldLogin = await env.rawReq("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "test-pass" }),
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await env.rawReq("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "new-pass" }),
    });
    expect(newLogin.status).toBe(200);
    const newCookie = `xmo_session=${/xmo_session=([^;]+)/.exec(newLogin.headers.get("set-cookie") ?? "")![1]}`;

    const logout = await env.rawReq("/api/auth/logout", {
      method: "POST",
      headers: { cookie },
    });
    expect(logout.status).toBe(200);
    const afterLogout = await env.rawReq("/api/auth/me", { headers: { cookie } });
    expect(afterLogout.status).toBe(401);

    const wrongCurrent = await env.rawReq("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: newCookie },
      body: JSON.stringify({ currentPassword: "wrong", newPassword: "x" }),
    });
    expect(wrongCurrent.status).toBe(400);

    const restoreOk = await env.rawReq("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: newCookie },
      body: JSON.stringify({ currentPassword: "new-pass", newPassword: "test-pass" }),
    });
    expect(restoreOk.status).toBe(200);
  });

  it("creates, uses and revokes API keys", async () => {
    const created = await env.post<ApiKeyCreatedDto>("/api/keys", { name: "scripts" });
    expect(created.key.startsWith("xmo_")).toBe(true);
    expect(created.keyPrefix).toBe(created.key.slice(0, 12));

    const list = await env.json<{ id: number; name: string; keyPrefix: string }[]>("/api/keys");
    expect(list.some((key) => key.id === created.id && key.name === "scripts")).toBe(true);
    expect((list[0] as any).key).toBeUndefined();

    const stats = await env.rawReq("/api/stats", {
      headers: { authorization: `Bearer ${created.key}` },
    });
    expect(stats.status).toBe(200);

    const headerStats = await env.rawReq("/api/stats", {
      headers: { "x-api-key": created.key },
    });
    expect(headerStats.status).toBe(200);

    const manageKeys = await env.rawReq("/api/keys", {
      headers: { authorization: `Bearer ${created.key}` },
    });
    expect(manageKeys.status).toBe(403);

    const del = await env.json<{ ok: boolean }>(`/api/keys/${created.id}`, { method: "DELETE" });
    expect(del.ok).toBe(true);

    const revoked = await env.rawReq("/api/stats", {
      headers: { authorization: `Bearer ${created.key}` },
    });
    expect(revoked.status).toBe(401);
  });

  it("publishes, serves and deletes Android APK releases", async () => {
    const key = await env.post<ApiKeyCreatedDto>("/api/keys", { name: "publisher" });

    const noReleases = await env.json<AndroidReleaseDto[]>("/api/android/releases");
    expect(noReleases).toEqual([]);
    const missingLatest = await env.req("/api/android/releases/latest");
    expect(missingLatest.status).toBe(404);

    const apk = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5]);
    const form = new FormData();
    form.set(
      "apk",
      new File([apk], "app-debug.apk", { type: "application/vnd.android.package-archive" }),
    );
    form.set("versionCode", "7");
    form.set("versionName", "0.2.0");
    form.set("notes", "Auto-update test release");

    const publish = await env.rawReq("/api/android/releases", {
      method: "POST",
      headers: { authorization: `Bearer ${key.key}` },
      body: form,
    });
    expect(publish.status).toBe(201);
    const release = (await publish.json()) as AndroidReleaseDto;
    expect(release.versionCode).toBe(7);
    expect(release.versionName).toBe("0.2.0");
    expect(release.notes).toBe("Auto-update test release");
    expect(release.sizeBytes).toBe(apk.byteLength);
    expect(release.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(release.downloadUrl).toBe(`/api/android/releases/${release.id}/download`);

    const latest = await env.json<AndroidReleaseDto>("/api/android/releases/latest");
    expect(latest.id).toBe(release.id);

    const download = await env.req(release.downloadUrl);
    expect(download.status).toBe(200);
    expect(download.headers.get("content-type")).toBe("application/vnd.android.package-archive");
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(apk);

    const duplicate = new FormData();
    duplicate.set("apk", new File([apk], "app.apk"));
    duplicate.set("versionCode", "7");
    duplicate.set("versionName", "0.2.1");
    const dupRes = await env.req("/api/android/releases", {
      method: "POST",
      headers: { authorization: `Bearer ${key.key}` },
      body: duplicate,
    });
    expect(dupRes.status).toBe(409);

    const invalid = new FormData();
    invalid.set("apk", new File([apk], "app.apk"));
    invalid.set("versionCode", "0");
    invalid.set("versionName", "0.2.0");
    const invalidRes = await env.req("/api/android/releases", {
      method: "POST",
      headers: { authorization: `Bearer ${key.key}` },
      body: invalid,
    });
    expect(invalidRes.status).toBe(400);

    const del = await env.json<{ ok: boolean }>(`/api/android/releases/${release.id}`, {
      method: "DELETE",
    });
    expect(del.ok).toBe(true);
    const gone = await env.req(release.downloadUrl);
    expect(gone.status).toBe(404);
    const files = fs.readdirSync(`${env.dataDir}/android-releases`);
    expect(files).toEqual([]);
  });
});

describe("first-run setup", () => {
  it("requires creating the first account before the API opens", async () => {
    const env = await createTestEnv("xmo-setup-", { initialUser: false });
    try {
      const status = await env.rawReq("/api/auth/status");
      const body = (await status.json()) as AuthStatusDto;
      expect(body.setupRequired).toBe(true);
      expect(body.authenticated).toBe(false);

      const denied = await env.rawReq("/api/stats");
      expect(denied.status).toBe(401);

      const setup = await env.rawReq("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "owner", password: "pw" }),
      });
      expect(setup.status).toBe(201);
      const cookie = /xmo_session=([^;]+)/.exec(setup.headers.get("set-cookie") ?? "")![0];

      const after = await env.rawReq("/api/auth/status", { headers: { cookie } });
      const afterBody = (await after.json()) as AuthStatusDto;
      expect(afterBody.setupRequired).toBe(false);
      expect(afterBody.authenticated).toBe(true);
      expect(afterBody.user?.username).toBe("owner");

      const again = await env.rawReq("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "other", password: "pw" }),
      });
      expect(again.status).toBe(409);
    } finally {
      await env.cleanup();
    }
  });
});
