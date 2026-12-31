import { type Db, getUserVersion, transaction } from "./database";

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const migrations: Migration[] = [
  {
    version: 1,
    name: "init",
    sql: `
CREATE TABLE library_roots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  scan_enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  recorded_at TEXT,
  rating INTEGER NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER,
  width INTEGER,
  height INTEGER,
  fps REAL,
  video_codec TEXT,
  audio_codec TEXT,
  container TEXT,
  bit_rate INTEGER,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  resume_ms INTEGER NOT NULL DEFAULT 0,
  play_count INTEGER NOT NULL DEFAULT 0,
  last_played_at TEXT,
  phash TEXT,
  thumb_key TEXT,
  thumb_state TEXT NOT NULL DEFAULT 'pending',
  sprite_key TEXT,
  sprite_meta TEXT,
  sprite_state TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  path TEXT NOT NULL UNIQUE,
  size_bytes INTEGER NOT NULL,
  mtime_ms INTEGER NOT NULL,
  quick_hash TEXT,
  status TEXT NOT NULL DEFAULT 'present',
  is_primary INTEGER NOT NULL DEFAULT 1,
  probed_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_files_video ON files(video_id);
CREATE INDEX idx_files_hash ON files(quick_hash);

CREATE TABLE tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  color TEXT,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE video_tags (
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (video_id, tag_id)
);
CREATE INDEX idx_video_tags_tag ON video_tags(tag_id);

CREATE TABLE creators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE video_creators (
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  creator_id INTEGER NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  PRIMARY KEY (video_id, creator_id)
);
CREATE INDEX idx_video_creators_creator ON video_creators(creator_id);

CREATE TABLE collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE collection_videos (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, video_id)
);
CREATE INDEX idx_collection_videos_video ON collection_videos(video_id);

CREATE TABLE markers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER,
  title TEXT NOT NULL DEFAULT '',
  tag_id INTEGER REFERENCES tags(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_markers_video ON markers(video_id);

CREATE TABLE saved_filters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  filter_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  progress REAL NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  error TEXT,
  params_json TEXT,
  created_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);

CREATE VIRTUAL TABLE videos_fts USING fts5(
  title,
  details,
  content='videos',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER videos_ai AFTER INSERT ON videos BEGIN
  INSERT INTO videos_fts(rowid, title, details) VALUES (new.id, new.title, new.details);
END;

CREATE TRIGGER videos_ad AFTER DELETE ON videos BEGIN
  INSERT INTO videos_fts(videos_fts, rowid, title, details) VALUES('delete', old.id, old.title, old.details);
END;

CREATE TRIGGER videos_au AFTER UPDATE OF title, details ON videos BEGIN
  INSERT INTO videos_fts(videos_fts, rowid, title, details) VALUES('delete', old.id, old.title, old.details);
  INSERT INTO videos_fts(rowid, title, details) VALUES (new.id, new.title, new.details);
END;
`,
  },
  {
    version: 2,
    name: "filename-mapping-review",
    sql: `
ALTER TABLE videos ADD COLUMN code TEXT NOT NULL DEFAULT '';

CREATE TABLE pending_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT NOT NULL UNIQUE,
  root_id INTEGER REFERENCES library_roots(id) ON DELETE SET NULL,
  size_bytes INTEGER NOT NULL,
  mtime_ms INTEGER NOT NULL,
  quick_hash TEXT,
  matched INTEGER NOT NULL DEFAULT 0,
  rule_id TEXT,
  rule_name TEXT,
  groups_json TEXT NOT NULL DEFAULT '{}',
  title TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL DEFAULT '',
  performers_json TEXT NOT NULL DEFAULT '[]',
  recorded_at TEXT,
  error TEXT,
  ignored INTEGER NOT NULL DEFAULT 0,
  edited INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_pending_ignored ON pending_files(ignored, created_at);
`,
  },
  {
    version: 3,
    name: "auth-keys-releases",
    sql: `
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX idx_api_keys_user ON api_keys(user_id);

CREATE TABLE android_releases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version_code INTEGER NOT NULL UNIQUE,
  version_name TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL
);
      `,
  },
  {
    version: 4,
    name: "trash",
    sql: `
ALTER TABLE files ADD COLUMN trash_path TEXT;
CREATE INDEX idx_videos_deleted_at ON videos(deleted_at);
`,
  },
  {
    version: 5,
    name: "creator-images",
    sql: `
ALTER TABLE creators ADD COLUMN image_key TEXT;
`,
  },
  {
    version: 6,
    name: "creator-ratings",
    sql: `
ALTER TABLE creators ADD COLUMN rating INTEGER NOT NULL DEFAULT 0;
`,
  },
  {
    version: 7,
    name: "job-files",
    sql: `
ALTER TABLE jobs ADD COLUMN files_json TEXT;
`,
  },
  {
    version: 8,
    name: "misaka-root",
    sql: `
ALTER TABLE library_roots ADD COLUMN kind TEXT NOT NULL DEFAULT 'library';
`,
  },
  {
    version: 9,
    name: "misaka-moves",
    sql: `
CREATE TABLE IF NOT EXISTS misaka_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL,
  file_id INTEGER NOT NULL,
  video_id INTEGER NOT NULL,
  source_path TEXT NOT NULL,
  destination_path TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  error TEXT,
  started_at TEXT,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_misaka_moves_job ON misaka_moves(job_id);
CREATE INDEX IF NOT EXISTS idx_misaka_moves_status ON misaka_moves(status);
`,
  },
];

export const latestSchemaVersion = migrations[migrations.length - 1]!.version;

export function migrate(db: Db): number {
  let current = getUserVersion(db);
  for (const migration of migrations) {
    if (migration.version <= current) continue;
    transaction(db, () => {
      db.exec(migration.sql);
      db.exec(`PRAGMA user_version = ${migration.version}`);
    });
    current = migration.version;
  }
  return getUserVersion(db);
}
