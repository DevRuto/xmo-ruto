import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webappRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspaceRoot = path.resolve(webappRoot, "..");
const args = process.argv.slice(2);

function arg(name) {
  const index = args.indexOf(`--${name}`);
  if (index < 0) return undefined;
  const value = args[index + 1];
  return value && !value.startsWith("--") ? value : undefined;
}

function flag(name) {
  return args.includes(`--${name}`);
}

const gradlePath = path.join(workspaceRoot, "androidapp", "app", "build.gradle.kts");
let gradleVersionCode = "";
let gradleVersionName = "";
try {
  const gradle = fs.readFileSync(gradlePath, "utf8");
  gradleVersionCode = /versionCode\s*=\s*(\d+)/.exec(gradle)?.[1] ?? "";
  gradleVersionName = /versionName\s*=\s*"([^"]+)"/.exec(gradle)?.[1] ?? "";
} catch {
  // The defaults are only a convenience; pass --version-code/--version-name if absent.
}

const server = (arg("url") ?? process.env.XMO_SERVER_URL ?? "http://127.0.0.1:8420").replace(
  /\/+$/,
  "",
);
const apiKey = arg("key") ?? process.env.XMO_API_KEY ?? "";
const releaseApkPath = path.join(
  workspaceRoot,
  "androidapp",
  "app",
  "build",
  "outputs",
  "apk",
  "release",
  "app-release.apk",
);
const debugApkPath = path.join(
  workspaceRoot,
  "androidapp",
  "app",
  "build",
  "outputs",
  "apk",
  "debug",
  "app-debug.apk",
);
const apkPath = path.resolve(
  process.cwd(),
  arg("apk") ?? (fs.existsSync(releaseApkPath) ? releaseApkPath : debugApkPath),
);
const versionCode = arg("version-code") ?? gradleVersionCode;
const versionName = arg("version-name") ?? gradleVersionName;
const notes = arg("notes") ?? "";

if (flag("help") || (!versionCode && !gradleVersionCode)) {
  console.log(`Usage: npm run publish:android -- [options]

Options:
  --apk <path>           APK file (default app-release.apk if built, else app-debug.apk)
  --version-code <n>     Positive integer (default read from androidapp/app/build.gradle.kts)
  --version-name <name>  Display name, e.g. 0.2.0 (default read from build.gradle.kts)
  --notes <text>         Release notes
  --url <url>            Server URL (default $XMO_SERVER_URL or http://127.0.0.1:8420)
  --key <key>            API key (default $XMO_API_KEY)

Create an API key in the web UI under Settings -> API keys, then set XMO_API_KEY.`);
  process.exit(flag("help") ? 0 : 1);
}

if (!apiKey) {
  console.error("Missing API key. Pass --key or set XMO_API_KEY (Settings -> API keys).");
  process.exit(1);
}
if (!fs.existsSync(apkPath)) {
  console.error(
    `APK not found: ${apkPath}\nBuild it first with: cd androidapp && .\\gradlew.bat assembleDebug`,
  );
  process.exit(1);
}
if (!/^\d+$/.test(versionCode) || Number(versionCode) <= 0) {
  console.error(`Invalid version code: ${versionCode}`);
  process.exit(1);
}
if (!versionName) {
  console.error("Missing version name.");
  process.exit(1);
}

const apk = await fs.promises.readFile(apkPath);
const form = new FormData();
form.append(
  "apk",
  new Blob([apk], { type: "application/vnd.android.package-archive" }),
  path.basename(apkPath),
);
form.append("versionCode", versionCode);
form.append("versionName", versionName);
form.append("notes", notes);

console.log(
  `Publishing ${path.basename(apkPath)} (${versionName}, code ${versionCode}) to ${server}…`,
);
let res;
try {
  res = await fetch(`${server}/api/android/releases`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    body: form,
  });
} catch (err) {
  console.error(`Could not reach ${server}: ${err?.message ?? err}`);
  process.exit(1);
}
const text = await res.text();
let data = null;
try {
  data = text ? JSON.parse(text) : null;
} catch {
  data = null;
}
if (!res.ok) {
  console.error(`Publish failed (${res.status}): ${data?.error ?? text}`);
  process.exit(1);
}
console.log(
  `Published release #${data.id}: ${data.versionName} (code ${data.versionCode}), ` +
    `${data.sizeBytes} bytes, sha256 ${data.sha256}`,
);
console.log(`Download URL: ${server}${data.downloadUrl}`);
