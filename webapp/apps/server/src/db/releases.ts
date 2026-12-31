import type { AndroidReleaseDto } from "@xmo/shared";
import { type Db, nowIso, transaction } from "./database";

function rowToRelease(row: any): AndroidReleaseDto {
  const id = Number(row.id);
  return {
    id,
    versionCode: Number(row.version_code),
    versionName: row.version_name,
    notes: row.notes ?? "",
    fileName: row.file_name,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    createdAt: row.created_at,
    downloadUrl: `/api/android/releases/${id}/download`,
  };
}

export function listAndroidReleases(db: Db): AndroidReleaseDto[] {
  const rows = db
    .prepare("SELECT * FROM android_releases ORDER BY version_code DESC, id DESC")
    .all() as any[];
  return rows.map(rowToRelease);
}

export function getAndroidRelease(db: Db, id: number): AndroidReleaseDto | null {
  const row = db.prepare("SELECT * FROM android_releases WHERE id = ?").get(id) as any;
  return row ? rowToRelease(row) : null;
}

export function getAndroidReleaseByVersionCode(
  db: Db,
  versionCode: number,
): AndroidReleaseDto | null {
  const row = db
    .prepare("SELECT * FROM android_releases WHERE version_code = ?")
    .get(versionCode) as any;
  return row ? rowToRelease(row) : null;
}

export function getLatestAndroidRelease(db: Db): AndroidReleaseDto | null {
  const row = db
    .prepare("SELECT * FROM android_releases ORDER BY version_code DESC, id DESC LIMIT 1")
    .get() as any;
  return row ? rowToRelease(row) : null;
}

export function createAndroidRelease(
  db: Db,
  input: {
    versionCode: number;
    versionName: string;
    notes: string;
    fileName: string;
    sizeBytes: number;
    sha256: string;
  },
): AndroidReleaseDto {
  const result = db
    .prepare(
      `INSERT INTO android_releases(version_code, version_name, notes, file_name, size_bytes, sha256, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.versionCode,
      input.versionName,
      input.notes,
      input.fileName,
      input.sizeBytes,
      input.sha256,
      nowIso(),
    );
  return getAndroidRelease(db, Number(result.lastInsertRowid))!;
}

export function deleteAndroidRelease(db: Db, id: number): AndroidReleaseDto | null {
  const existing = getAndroidRelease(db, id);
  if (!existing) return null;
  transaction(db, () => {
    db.prepare("DELETE FROM android_releases WHERE id = ?").run(id);
  });
  return existing;
}
