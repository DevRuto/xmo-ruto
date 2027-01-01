import { z } from "zod";
import { parseFilename } from "./filename";
import { HENTAI_SHOW_RULE_ID, HENTAI_SHOW_RULE_NAME, parseHentaiShowFile } from "./shows";

export interface FilenameMappingRule {
  id: string;
  name: string;
  enabled: boolean;
  regex: string;
  titleTemplate: string;
  codeTemplate: string;
  performersTemplate: string;
  performersSplit: string;
}

export interface FilenameMappingResult {
  matched: boolean;
  ruleId: string | null;
  ruleName: string | null;
  groups: Record<string, string>;
  title: string;
  code: string;
  performers: string[];
  recordedAt: string | null;
  error: string | null;
}

export const DEFAULT_PERFORMERS_SPLIT = "\\s*[,&]\\s*";
export const DEFAULT_MAPPING_REGEX =
  "^(?<performers>.+?)\\s+-\\s+(?<title>.+?)(?:\\s+-\\s+(?<studio>.+))?$";

export const DEFAULT_FILENAME_RULES: readonly FilenameMappingRule[] = [
  {
    id: "default",
    name: "Performers - Title - Studio",
    enabled: true,
    regex: DEFAULT_MAPPING_REGEX,
    titleTemplate: "$<performers> - $<title>",
    codeTemplate: "$<studio>",
    performersTemplate: "$<performers>",
    performersSplit: DEFAULT_PERFORMERS_SPLIT,
  },
];

export function defaultFilenameRules(): FilenameMappingRule[] {
  return DEFAULT_FILENAME_RULES.map((rule) => ({ ...rule }));
}

function compileError(pattern: string, label: string): string | null {
  if (!pattern) return `${label} is required`;
  try {
    new RegExp(pattern);
    return null;
  } catch (err) {
    return `${label} is not a valid regular expression: ${err instanceof Error ? err.message : String(err)}`;
  }
}

export function validateFilenameRule(rule: {
  regex: string;
  performersSplit: string;
}): string | null {
  const regexError = compileError(rule.regex, "Filename regex");
  if (regexError) return regexError;
  if (rule.performersSplit) {
    return compileError(rule.performersSplit, "Performers split pattern");
  }
  return null;
}

export const filenameRuleSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(120),
    enabled: z.boolean(),
    regex: z.string().min(1).max(2000),
    titleTemplate: z.string().max(1000),
    codeTemplate: z.string().max(1000),
    performersTemplate: z.string().max(1000),
    performersSplit: z.string().max(500),
  })
  .superRefine((rule, ctx) => {
    const error = validateFilenameRule(rule);
    if (error) ctx.addIssue({ code: "custom", message: error, path: ["regex"] });
  });

export function sanitizeFilenameRules(raw: unknown): FilenameMappingRule[] {
  if (!Array.isArray(raw)) return defaultFilenameRules();
  const out: FilenameMappingRule[] = [];
  for (const item of raw) {
    const parsed = filenameRuleSchema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
    if (out.length >= 50) break;
  }
  return out;
}

function expandTemplate(template: string, groups: Record<string, string>): string {
  return template
    .replace(/\$<([A-Za-z_][A-Za-z0-9_]*)>/g, (_match, name: string) => groups[name] ?? "")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—:|]+|[\s\-–—:|]+$/g, "")
    .trim();
}

function splitPerformers(raw: string, splitPattern: string): string[] {
  if (!raw) return [];
  let splitter: RegExp;
  try {
    splitter = new RegExp(splitPattern || DEFAULT_PERFORMERS_SPLIT);
  } catch {
    splitter = new RegExp(DEFAULT_PERFORMERS_SPLIT);
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(splitter)) {
    const name = part.trim().replace(/\s+/g, " ").slice(0, 120);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function stripExtension(name: string): string {
  return name.replace(/\.[A-Za-z0-9]{1,8}$/, "");
}

/**
 * Applies the first enabled filename rule that matches the file's base name
 * (extension excluded). Templates substitute named capture groups with
 * `$<group>`; unmatched files fall back to the built-in filename parser.
 */
export function applyFilenameMapping(
  fileName: string,
  rules: readonly FilenameMappingRule[],
): FilenameMappingResult {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  const fallback = parseFilename(base);
  const stem = stripExtension(base);
  const showInfo = parseHentaiShowFile(fileName);
  if (showInfo) {
    return {
      matched: true,
      ruleId: HENTAI_SHOW_RULE_ID,
      ruleName: HENTAI_SHOW_RULE_NAME,
      groups: { show: showInfo.show, episode: showInfo.episode ?? "" },
      title: showInfo.title,
      code: "",
      performers: [],
      recordedAt: fallback.recordedAt,
      error: null,
    };
  }
  let firstError: string | null = null;

  for (const rule of rules) {
    if (!rule.enabled) continue;
    let regex: RegExp;
    try {
      regex = new RegExp(rule.regex);
    } catch (err) {
      if (!firstError) {
        firstError = `Rule “${rule.name}” has an invalid regex: ${err instanceof Error ? err.message : String(err)}`;
      }
      continue;
    }
    const match = regex.exec(stem);
    if (!match) continue;

    const groups: Record<string, string> = {};
    if (match.groups) {
      for (const [key, value] of Object.entries(match.groups)) groups[key] = value ?? "";
    }
    const title = expandTemplate(rule.titleTemplate, groups) || fallback.title;
    const code = expandTemplate(rule.codeTemplate, groups);
    const performersRaw = expandTemplate(rule.performersTemplate, groups);
    return {
      matched: true,
      ruleId: rule.id,
      ruleName: rule.name,
      groups,
      title,
      code,
      performers: splitPerformers(performersRaw, rule.performersSplit),
      recordedAt: fallback.recordedAt,
      error: null,
    };
  }

  return {
    matched: false,
    ruleId: null,
    ruleName: null,
    groups: {},
    title: fallback.title,
    code: "",
    performers: [],
    recordedAt: fallback.recordedAt,
    error: firstError,
  };
}
