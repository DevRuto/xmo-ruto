export const HENTAI_FOLDER_NAME = "Hentai";
export const HENTAI_SHOW_RULE_ID = "hentai-show";
export const HENTAI_SHOW_RULE_NAME = "Hentai show";

export interface HentaiShowFileInfo {
  show: string;
  episode: string | null;
  folder: string | null;
  title: string;
}

const METADATA_RE = /\[[^\]]*\]|【[^】]*】|\{[^}]*\}/g;
const SHOW_EPISODE_RE = /^(?<show>.+?)\s+-\s+(?<episode>\d+(?:\.\d+)?)\b/;

function lastIndexEqualFold(segments: string[], value: string): number {
  const needle = value.toLowerCase();
  for (let index = segments.length - 1; index >= 0; index--) {
    if ((segments[index] ?? "").toLowerCase() === needle) return index;
  }
  return -1;
}

function stripMetadata(stem: string): string {
  return stem
    .replace(METADATA_RE, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—._]+|[\s\-–—._]+$/g, "")
    .trim();
}

/**
 * Parses `<root>/Hentai/<show folder>/<show> - <episode> [metadata].ext`.
 * The immediate folder below Hentai is the show name; bracketed metadata is ignored.
 */
export function parseHentaiShowFile(filePath: string): HentaiShowFileInfo | null {
  const segments = filePath.split(/[\\/]+/).filter(Boolean);
  const hentaiIndex = lastIndexEqualFold(segments, HENTAI_FOLDER_NAME);
  if (hentaiIndex < 0) return null;
  const relative = segments.slice(hentaiIndex + 1);
  if (!relative.length) return null;

  const fileName = relative[relative.length - 1]!;
  const directorySegments = relative.slice(0, -1);
  const showFolder = directorySegments.length
    ? directorySegments[directorySegments.length - 1]!
    : null;
  const folder = directorySegments.length ? directorySegments.join("/") : null;

  const stem = fileName.replace(/\.[A-Za-z0-9]{1,8}$/, "");
  const cleaned = stripMetadata(stem);
  const match = SHOW_EPISODE_RE.exec(cleaned);
  const filenameShow = match?.groups?.show?.trim() ?? "";
  const show = (showFolder?.trim() || filenameShow || cleaned || "Untitled")
    .replace(/\s+/g, " ")
    .slice(0, 120);
  const episode = match?.groups?.episode?.trim() || null;
  const title = episode ? `${show} - ${episode}` : showFolder && cleaned ? cleaned : show;

  return { show, episode, folder, title };
}

export function isHentaiPath(filePath: string): boolean {
  return parseHentaiShowFile(filePath) !== null;
}
