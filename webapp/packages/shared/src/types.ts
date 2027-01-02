import type { FilenameMappingRule } from "./mapping";

export type ThumbState = "pending" | "ready" | "failed";
export type SpriteState = "pending" | "ready" | "failed";
export type FileStatus = "present" | "missing" | "trashed";
export type PlaybackStrategy = "direct" | "hls";
export type JobStatus = "queued" | "running" | "done" | "error" | "cancelled";
export type LibraryRootKind = "library" | "misaka";

export interface SpriteMeta {
  tileW: number;
  tileH: number;
  cols: number;
  rows: number;
  intervalMs: number;
  frameCount: number;
  sheetCount: number;
}

export interface TagDto {
  id: number;
  name: string;
  color: string | null;
  description: string;
  videoCount?: number;
}

export interface CreatorDto {
  id: number;
  name: string;
  description: string;
  imageKey: string | null;
  createdAt: string;
  rating: number;
  videoCount?: number;
  misakaVideoCount?: number;
  javVideoCount?: number;
  totalSizeBytes?: number;
}

export interface MarkerDto {
  id: number;
  videoId: number;
  startMs: number;
  endMs: number | null;
  title: string;
  tagId: number | null;
  tagName: string | null;
}

export interface VideoSummary {
  id: number;
  title: string;
  code: string;
  details: string;
  recordedAt: string | null;
  rating: number;
  favorite: boolean;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  container: string | null;
  bitRate: number | null;
  sizeBytes: number;
  resumeMs: number;
  playCount: number;
  lastPlayedAt: string | null;
  thumbKey: string | null;
  thumbState: ThumbState;
  spriteKey: string | null;
  spriteMeta: SpriteMeta | null;
  spriteState: SpriteState;
  fileStatus: "present" | "missing" | "mixed" | "none";
  onMisaka: boolean;
  createdAt: string;
  updatedAt: string;
  tags: TagDto[];
  creators: CreatorDto[];
  markerCount: number;
}

export interface VideoFileDto {
  id: number;
  videoId: number;
  path: string;
  sizeBytes: number;
  mtimeMs: number;
  quickHash: string | null;
  status: FileStatus;
  isPrimary: boolean;
}

export interface VideoDetail extends VideoSummary {
  phash: string | null;
  files: VideoFileDto[];
  markers: MarkerDto[];
  collectionIds: number[];
}

export interface TrashItemDto {
  id: number;
  title: string;
  code: string;
  details: string;
  recordedAt: string | null;
  durationMs: number | null;
  sizeBytes: number;
  thumbKey: string | null;
  deletedAt: string;
  tags: TagDto[];
  creators: CreatorDto[];
  files: VideoFileDto[];
}

export interface VideoListResult {
  videos: VideoSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface SubtitleTrackInfo {
  index: number;
  format: string;
  language: string | null;
  title: string | null;
  default: boolean;
  forced: boolean;
  bitmap: boolean;
}

export interface SubtitleTrack extends SubtitleTrackInfo {
  url: string | null;
}

export interface PlaybackInfo {
  strategy: PlaybackStrategy;
  url: string;
  container: string | null;
  videoCodec: string | null;
  audioCodec: string | null;
  durationMs: number | null;
  fileId: number;
  transcoded: boolean;
  subtitles: SubtitleTrack[];
}

export interface CollectionDto {
  id: number;
  name: string;
  description: string;
  videoCount?: number;
  createdAt: string;
}

export interface CollectionDetail extends CollectionDto {
  videos: VideoSummary[];
}

export interface ShowDto {
  id: string;
  name: string;
  folder: string;
  rootId: number;
  rootName: string;
  videoCount: number;
  coverVideoId: number | null;
  coverThumbKey: string | null;
}

export interface ShowDetailDto extends ShowDto {
  videos: VideoSummary[];
}

export interface SavedFilterDto {
  id: number;
  name: string;
  filterJson: string;
  createdAt: string;
}

export interface LibraryRootDto {
  id: number;
  path: string;
  name: string;
  scanEnabled: boolean;
  kind: LibraryRootKind;
  createdAt: string;
  videoCount?: number;
  missingCount?: number;
}

export interface MisakaStatusDto {
  configured: boolean;
  path: string | null;
  rootId: number | null;
}

export type MisakaMoveStatus =
  "pending" | "copying" | "copied" | "relocated" | "done" | "failed" | "cancelled";

export interface MisakaMoveDto {
  id: number;
  jobId: number;
  fileId: number;
  videoId: number;
  title: string | null;
  sourcePath: string;
  destinationPath: string | null;
  sizeBytes: number;
  status: MisakaMoveStatus;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface MisakaRecoveryReportDto {
  ranAt: string;
  reason: string;
  ok: boolean;
  tempFilesRemoved: number;
  movesCompleted: number;
  strayCopiesRemoved: number;
  leftoverSourcesRemoved: number;
  hashChecked: number;
  hashFailures: number;
  issues: string[];
  actions: string[];
}

export interface MisakaOverviewDto {
  status: MisakaStatusDto;
  totals: {
    videos: number;
    files: number;
    bytes: number;
  };
  jobs: JobDto[];
  moves: MisakaMoveDto[];
  recovery: MisakaRecoveryReportDto | null;
}

export interface JobDto {
  id: number;
  type: string;
  status: JobStatus;
  progress: number;
  message: string;
  files: string[];
  error: string | null;
  paramsJson: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface SettingsDto {
  watchEnabled: boolean;
  cacheBudgetMb: number;
  autoplay: boolean;
  defaultVolume: number;
  ignorePatterns: string[];
  reviewNewFiles: boolean;
  filenameRules: FilenameMappingRule[];
}

export interface PendingFileDto {
  id: number;
  path: string;
  fileName: string;
  rootId: number | null;
  rootName: string | null;
  sizeBytes: number;
  mtimeMs: number;
  quickHash: string | null;
  matched: boolean;
  ruleId: string | null;
  ruleName: string | null;
  groups: Record<string, string>;
  title: string;
  code: string;
  performers: string[];
  recordedAt: string | null;
  error: string | null;
  ignored: boolean;
  edited: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StorageStatsDto {
  totalBytes: number;
  b2Bytes: number;
  misakaBytes: number;
  hentaiBytes: number;
  javBytes: number;
}

export interface HealthDto {
  ok: boolean;
  version: string;
  dbVersion: number;
  ffmpeg: { available: boolean; version: string | null };
  ffprobe: { available: boolean; version: string | null };
  storage: StorageStatsDto;
  activeJob: JobDto | null;
  activeJobs: JobDto[];
}

export interface UserDto {
  id: number;
  username: string;
  createdAt: string;
}

export interface AuthStatusDto {
  setupRequired: boolean;
  authenticated: boolean;
  user: UserDto | null;
  authType?: "session" | "basic" | "apiKey" | null;
}

export interface ApiKeyDto {
  id: number;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface ApiKeyCreatedDto extends ApiKeyDto {
  key: string;
}

export type UploadOutcome = "pending" | "added" | "relinked" | "duplicate";

export interface UploadResultDto {
  fileName: string;
  sizeBytes: number;
  outcome: UploadOutcome;
  pendingId: number | null;
  videoId: number | null;
  jobId: number | null;
}

export interface AndroidReleaseDto {
  id: number;
  versionCode: number;
  versionName: string;
  notes: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
  downloadUrl: string;
}

export interface RootThumb {
  videoId: number;
  thumbKey: string;
}

export interface RootStats {
  id: number;
  name: string;
  path: string;
  videos: number;
  missing: number;
  thumbs: RootThumb[];
}

export interface LibraryFolderDto {
  name: string;
  /** Folder path relative to the library root, "/"-separated ("" for the root itself). */
  path: string;
  /** Number of videos in this folder and all of its subfolders. */
  videos: number;
  children: LibraryFolderDto[];
}

export interface LibraryRootFolderDto extends LibraryFolderDto {
  rootId: number;
  rootPath: string;
}

export interface StatsDto {
  videos: number;
  trash: number;
  pendingFiles: number;
  durationMs: number;
  hours: number;
  bytes: number;
  plays: number;
  favorites: number;
  inProgress: number;
  tags: number;
  creators: number;
  collections: number;
  markers: number;
  roots: RootStats[];
}

export interface ServerEvent {
  type: "job" | "job.done" | "library" | "hello" | "ping";
  job?: JobDto;
  jobId?: number;
}
