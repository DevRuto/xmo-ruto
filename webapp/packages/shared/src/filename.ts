export interface ParsedFilename {
  title: string;
  recordedAt: string | null;
}

const DATE_TIME_RE =
  /(?<![0-9])(\d{4})[-_.](\d{2})[-_.](\d{2})(?:[ T_-]+(\d{2})[-_.:](\d{2})[-_.:](\d{2}))?(?![0-9])/;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function buildIso(
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  s: number,
): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  if (h > 23 || mi > 59 || s > 59) return null;
  return `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}.000Z`;
}

function cleanTitle(input: string): string {
  let s = input.replace(/[_.]+/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/[([{]\s*[)\]}]/g, " ");
  s = s.replace(/[([{]\s*$/g, "").replace(/^\s*[)\]}]/g, "");
  s = s.replace(/(?:[-–—]\s+){2,}/g, "- ");
  s = s.replace(/^[\s\-–—.]+/, "").replace(/\s*[-–—]\s*$/, "");
  s = s.replace(/[([{]\s*$/g, "").replace(/^\s*[)\]}]/g, "");
  return s.replace(/\s+/g, " ").trim();
}

/**
 * Derives a display title and a recorded-at timestamp (wall clock stored as UTC)
 * from a media filename.
 */
export function parseFilename(baseName: string): ParsedFilename {
  const withoutExt = baseName.replace(/\.[A-Za-z0-9]{1,8}$/, "");
  const match = DATE_TIME_RE.exec(withoutExt);

  if (!match) {
    const title = cleanTitle(withoutExt) || withoutExt || "Untitled";
    return { title, recordedAt: null };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] !== undefined ? Number(match[4]) : 0;
  const minute = match[5] !== undefined ? Number(match[5]) : 0;
  const second = match[6] !== undefined ? Number(match[6]) : 0;
  const iso = buildIso(year, month, day, hour, minute, second);

  if (!iso) {
    const title = cleanTitle(withoutExt) || withoutExt || "Untitled";
    return { title, recordedAt: null };
  }

  const before = withoutExt.slice(0, match.index);
  const after = withoutExt.slice(match.index + match[0].length);
  const title = cleanTitle(`${before} ${after}`) || cleanTitle(withoutExt) || "Untitled";
  return { title, recordedAt: iso };
}
