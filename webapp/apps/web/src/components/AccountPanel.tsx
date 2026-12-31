import { useQueryClient } from "@tanstack/react-query";
import type { AndroidReleaseDto, ApiKeyDto } from "@xmo/shared";
import {
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Smartphone,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { errorMessage, formatBytes, formatRelative } from "../lib/format";
import { useAndroidReleases, useApiKeys } from "../lib/queries";
import { Button, ConfirmDialog, Field, Input, Spinner, Textarea } from "./ui";

export function AccountPanel() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: keys = [], isLoading: keysLoading } = useApiKeys();
  const { data: releases = [], isLoading: releasesLoading } = useAndroidReleases();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordNote, setPasswordNote] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [keyName, setKeyName] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokingKey, setRevokingKey] = useState<ApiKeyDto | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const [apkFile, setApkFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [versionCode, setVersionCode] = useState("");
  const [versionName, setVersionName] = useState("");
  const [releaseNotes, setReleaseNotes] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [releaseNote, setReleaseNote] = useState<string | null>(null);
  const [deletingRelease, setDeletingRelease] = useState<AndroidReleaseDto | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    if (!passwordNote) return;
    const timer = window.setTimeout(() => setPasswordNote(null), 2500);
    return () => window.clearTimeout(timer);
  }, [passwordNote]);

  useEffect(() => {
    if (!releaseNote) return;
    const timer = window.setTimeout(() => setReleaseNote(null), 2500);
    return () => window.clearTimeout(timer);
  }, [releaseNote]);

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (passwordBusy) return;
    if (!currentPassword || !newPassword) {
      setPasswordError("Enter your current and new password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    setPasswordError(null);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordNote("Password updated");
    } catch (err) {
      setPasswordError(errorMessage(err));
    } finally {
      setPasswordBusy(false);
    }
  };

  const createKey = async () => {
    const name = keyName.trim();
    if (!name || keyBusy) return;
    setKeyBusy(true);
    setKeyError(null);
    setCreatedKey(null);
    try {
      const created = await api.createApiKey(name);
      setCreatedKey(created.key);
      setCopied(false);
      setKeyName("");
      void qc.invalidateQueries({ queryKey: ["apiKeys"] });
    } catch (err) {
      setKeyError(errorMessage(err));
    } finally {
      setKeyBusy(false);
    }
  };

  const copyKey = async () => {
    if (!createdKey) return;
    try {
      await navigator.clipboard.writeText(createdKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const revokeKey = async () => {
    if (!revokingKey) return;
    setRevokeBusy(true);
    try {
      await api.deleteApiKey(revokingKey.id);
      setRevokingKey(null);
      void qc.invalidateQueries({ queryKey: ["apiKeys"] });
    } catch (err) {
      setKeyError(errorMessage(err));
      setRevokingKey(null);
    } finally {
      setRevokeBusy(false);
    }
  };

  const publishRelease = async () => {
    if (publishing) return;
    setReleaseError(null);
    setReleaseNote(null);
    if (!apkFile) {
      setReleaseError("Choose an .apk file to publish.");
      return;
    }
    const code = Number(versionCode);
    if (!Number.isInteger(code) || code <= 0) {
      setReleaseError("Version code must be a positive integer.");
      return;
    }
    const name = versionName.trim();
    if (!name) {
      setReleaseError("Version name is required, for example 0.2.0.");
      return;
    }
    setPublishing(true);
    try {
      const form = new FormData();
      form.append("apk", apkFile, apkFile.name);
      form.append("versionCode", String(code));
      form.append("versionName", name);
      form.append("notes", releaseNotes.trim());
      await api.publishAndroidRelease(form);
      setApkFile(null);
      setFileInputKey((value) => value + 1);
      setReleaseNotes("");
      setReleaseNote("Release published");
      void qc.invalidateQueries({ queryKey: ["androidReleases"] });
    } catch (err) {
      setReleaseError(errorMessage(err));
    } finally {
      setPublishing(false);
    }
  };

  const deleteRelease = async () => {
    if (!deletingRelease) return;
    setDeleteBusy(true);
    try {
      await api.deleteAndroidRelease(deletingRelease.id);
      setDeletingRelease(null);
      void qc.invalidateQueries({ queryKey: ["androidReleases"] });
    } catch (err) {
      setReleaseError(errorMessage(err));
      setDeletingRelease(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const latest = releases[0] ?? null;

  return (
    <>
      {/* Account */}
      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <UserRound className="h-4 w-4 text-indigo-300" />
          <h2 className="text-sm font-semibold text-zinc-100">Account</h2>
          <span className="font-mono text-[11px] text-zinc-400">@{user.username}</span>
          <span className="flex-1" />
          {passwordNote && (
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-indigo-300">
              {passwordNote}
            </span>
          )}
        </div>
        <p className="mb-3 text-xs leading-relaxed text-zinc-500">
          The deck is locked behind this account. Sessions last 30 days and are stored in an
          HTTP-only cookie; HTTP Basic auth also works with the same username and password.
        </p>
        <form
          onSubmit={(event) => void changePassword(event)}
          className="grid gap-3 rounded-lg border border-line bg-surface-2 p-3 sm:grid-cols-3"
        >
          <Field label="Current password">
            <Input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
            />
          </Field>
          <Field label="New password">
            <Input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Confirm new password">
            <Input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <div className="sm:col-span-3 flex flex-wrap items-center gap-2">
            <Button type="submit" variant="secondary" size="sm" disabled={passwordBusy}>
              {passwordBusy && <Spinner />}
              Update password
            </Button>
            {passwordError && <span className="text-xs text-red-400">{passwordError}</span>}
          </div>
        </form>
      </section>

      {/* API keys */}
      <section className="card p-4">
        <div className="mb-3 flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-indigo-300" />
          <h2 className="text-sm font-semibold text-zinc-100">API keys</h2>
          <span className="text-xs text-zinc-500">{keys.length} active</span>
        </div>
        <p className="mb-3 text-xs leading-relaxed text-zinc-500">
          API keys let scripts and external services call the full API without a browser login. Send
          the key as{" "}
          <code className="font-mono text-zinc-400">Authorization: Bearer &lt;key&gt;</code> or{" "}
          <code className="font-mono text-zinc-400">X-API-Key: &lt;key&gt;</code>. Keys cannot
          manage keys or change the account password.
        </p>

        <div className="mb-3 flex flex-wrap items-end gap-2">
          <div className="min-w-[200px] flex-1">
            <span className="label">Key name</span>
            <Input
              value={keyName}
              onChange={(event) => setKeyName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void createKey();
              }}
              placeholder="e.g. automation / android"
              maxLength={80}
            />
          </div>
          <Button
            variant="primary"
            onClick={() => void createKey()}
            disabled={!keyName.trim() || keyBusy}
          >
            {keyBusy ? <Spinner /> : <KeyRound className="h-4 w-4" />}
            Create key
          </Button>
        </div>

        {keyError && <div className="mb-3 text-sm text-red-400">{keyError}</div>}

        {createdKey && (
          <div className="mb-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Key created — copy it now, it will not be shown again.
            </div>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-md border border-line bg-surface-0 px-2 py-1.5 font-mono text-[11px] text-zinc-200">
                {createdKey}
              </code>
              <Button variant="secondary" size="sm" onClick={() => void copyKey()}>
                {copied ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        )}

        {keysLoading ? (
          <div className="py-3 text-center text-xs text-zinc-500">Loading keys…</div>
        ) : keys.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-xs text-zinc-500">
            No API keys yet. Create one for scripts, backups or the Android app.
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-line">
            {keys.map((key) => (
              <div
                key={key.id}
                className="flex flex-wrap items-center gap-3 border-b border-line-soft px-3 py-2.5 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-zinc-100">{key.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-zinc-500">
                    <span className="text-zinc-400">{key.keyPrefix}…</span>
                    <span>created {formatRelative(key.createdAt)}</span>
                    <span>
                      {key.lastUsedAt
                        ? `last used ${formatRelative(key.lastUsedAt)}`
                        : "never used"}
                    </span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setRevokingKey(key)}
                  title="Revoke key"
                  aria-label={`Revoke ${key.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5 text-zinc-500 hover:text-red-400" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Android releases */}
      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Smartphone className="h-4 w-4 text-indigo-300" />
          <h2 className="text-sm font-semibold text-zinc-100">Android app releases</h2>
          <span className="flex-1" />
          {releaseNote && (
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-indigo-300">
              {releaseNote}
            </span>
          )}
        </div>
        <p className="mb-3 text-xs leading-relaxed text-zinc-500">
          Publish an APK here and the Android companion checks{" "}
          <code className="font-mono text-zinc-400">/api/android/releases/latest</code> for a newer{" "}
          <code className="font-mono text-zinc-400">versionCode</code>. You can also publish from a
          script with an API key:{" "}
          <code className="font-mono text-zinc-400">npm run publish:android</code>.
        </p>

        <div className="mb-4 rounded-lg border border-line bg-surface-2 p-3">
          {latest ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-zinc-100">
                  Latest: v{latest.versionName}{" "}
                  <span className="font-mono text-[11px] text-zinc-500">
                    (code {latest.versionCode})
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[10.5px] text-zinc-500">
                  {formatBytes(latest.sizeBytes)} · published {formatRelative(latest.createdAt)}
                </div>
                {latest.notes && (
                  <div className="mt-1 whitespace-pre-wrap text-xs text-zinc-400">
                    {latest.notes}
                  </div>
                )}
              </div>
              <a
                href={latest.downloadUrl}
                className="btn btn-secondary btn-sm"
                title="Download latest APK"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            </div>
          ) : (
            <div className="text-xs text-zinc-500">No releases published yet.</div>
          )}
        </div>

        <div className="grid gap-3 rounded-lg border border-line bg-surface-2 p-3 lg:grid-cols-2">
          <Field label="APK file">
            <input
              key={fileInputKey}
              type="file"
              accept=".apk,application/vnd.android.package-archive"
              onChange={(event) => setApkFile(event.target.files?.[0] ?? null)}
              className="input text-xs"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Version code">
              <Input
                type="number"
                min={1}
                value={versionCode}
                onChange={(event) => setVersionCode(event.target.value)}
                placeholder="2"
              />
            </Field>
            <Field label="Version name">
              <Input
                value={versionName}
                onChange={(event) => setVersionName(event.target.value)}
                placeholder="0.2.0"
              />
            </Field>
          </div>
          <div className="lg:col-span-2">
            <Field label="Release notes (optional)">
              <Textarea
                rows={2}
                value={releaseNotes}
                onChange={(event) => setReleaseNotes(event.target.value)}
                placeholder="What changed in this build?"
              />
            </Field>
          </div>
          <div className="lg:col-span-2 flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={() => void publishRelease()} disabled={publishing}>
              {publishing ? <Spinner /> : <Upload className="h-4 w-4" />}
              Publish APK
            </Button>
            {releaseError && <span className="text-xs text-red-400">{releaseError}</span>}
          </div>
        </div>

        {releasesLoading ? (
          <div className="mt-3 py-2 text-center text-xs text-zinc-500">Loading releases…</div>
        ) : releases.length > 1 ? (
          <div className="mt-3 overflow-hidden rounded-lg border border-line">
            {releases.map((release) => (
              <div
                key={release.id}
                className="flex flex-wrap items-center gap-3 border-b border-line-soft px-3 py-2.5 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-zinc-200">
                    v{release.versionName}{" "}
                    <span className="font-mono text-[11px] text-zinc-500">
                      code {release.versionCode}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10.5px] text-zinc-500">
                    {formatBytes(release.sizeBytes)} · {formatRelative(release.createdAt)}
                  </div>
                </div>
                <a href={release.downloadUrl} className="btn btn-ghost btn-sm" title="Download APK">
                  <Download className="h-3.5 w-3.5" />
                </a>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setDeletingRelease(release)}
                  title="Delete release"
                  aria-label={`Delete ${release.versionName}`}
                >
                  <Trash2 className="h-3.5 w-3.5 text-zinc-500 hover:text-red-400" />
                </Button>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <ConfirmDialog
        open={revokingKey !== null}
        onClose={() => setRevokingKey(null)}
        title="Revoke API key"
        message={
          <>
            Revoke <strong className="text-zinc-200">{revokingKey?.name}</strong>? Any script or
            device using it will immediately receive 401 responses.
          </>
        }
        confirmLabel="Revoke key"
        danger
        busy={revokeBusy}
        onConfirm={() => void revokeKey()}
      />

      <ConfirmDialog
        open={deletingRelease !== null}
        onClose={() => setDeletingRelease(null)}
        title="Delete Android release"
        message={
          <>
            Delete <strong className="text-zinc-200">v{deletingRelease?.versionName}</strong> (code{" "}
            {deletingRelease?.versionCode}) and its APK? Devices that already downloaded it keep
            their copy.
          </>
        }
        confirmLabel="Delete release"
        danger
        busy={deleteBusy}
        onConfirm={() => void deleteRelease()}
      />
    </>
  );
}
