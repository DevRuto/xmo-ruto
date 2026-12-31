export const VIDEO_EXTENSIONS = [
  "mkv",
  "mp4",
  "m4v",
  "mov",
  "avi",
  "wmv",
  "webm",
  "flv",
  "mpg",
  "mpeg",
  "ts",
  "m2ts",
  "mts",
  "3gp",
  "ogv",
  "divx",
  "vob",
  "rm",
  "rmvb",
  "asf",
] as const;

export const DEFAULT_PORT = 8420;

/**
 * Case-insensitive glob patterns matched against file/folder names of files that
 * are still being written or downloaded. The scanner and folder watcher always
 * skip these; extra user patterns are added on top via settings `ignorePatterns`.
 */
export const PARTIAL_FILE_PATTERNS: readonly string[] = [
  "*.part",
  "*.part.*",
  "*.partial",
  "*.partial.*",
  "*.tmp",
  "*.tmp.*",
  "*.temp",
  "*.temp.*",
  "*.crdownload",
  "*.download",
  "*.filepart",
  "*.opdownload",
  "*.aria2",
  "*.!qb",
  "*.!ut",
  "*.bc!",
  "*.xltd",
  "*.dtapart",
  "*.megasync",
];
export const SPRITE_TILE_W = 160;
export const SPRITE_TILE_H = 90;
export const SPRITE_COLS = 10;
export const SPRITE_ROWS = 10;
export const SPRITE_TARGET_FRAMES = 150;
export const MAX_TAG_NAME = 80;
export const MAX_TITLE = 300;
export const MAX_DETAILS = 20000;
