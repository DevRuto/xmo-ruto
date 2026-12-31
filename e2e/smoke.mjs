import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

/**
 * Browser smoke test against a running xmo-ruto server (use the Edge/Chrome already installed).
 * Usage: XMO_BASE_URL=http://127.0.0.1:8420 node e2e/smoke.mjs
 * Screenshots are written to e2e/screenshots/.
 */
const BASE = process.env.XMO_BASE_URL || "http://127.0.0.1:8420";
const candidates = [
  process.env.XMO_BROWSER_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/microsoft-edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);

const executablePath = candidates.find((p) => fs.existsSync(p));
if (!executablePath) {
  console.error("No Chromium-based browser found. Set XMO_BROWSER_PATH to a browser executable.");
  process.exit(1);
}

const shotsDir = path.join(process.cwd(), "e2e", "screenshots");
fs.mkdirSync(shotsDir, { recursive: true });

const failures = [];
const consoleErrors = [];
const check = (condition, message) => {
  if (condition) {
    console.log(`  ok   ${message}`);
  } else {
    console.error(`  FAIL ${message}`);
    failures.push(message);
  }
};

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => consoleErrors.push(`pageerror: ${error.message}`));

const shot = async (name) => {
  await page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
  console.log(`  shot ${name}.png`);
};

try {
  console.log(`\nLibrary (${BASE}/)`);
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.waitForSelector("h1:text('Library')");
  if ((await page.locator("a[href^='/videos/']").count()) === 0) {
    console.log("  (no videos indexed — skipping library/video checks)");
  } else {
    const cards = page.locator("a[href^='/videos/']");
    const count = await cards.count();
    check(count >= 1, `renders ${count} video card(s)`);
    await page.waitForTimeout(600);
    await shot("01-library");

    // Hover-scrub preview: moving across the card should switch to sprite frames (visible time pill).
    const box = await cards.first().boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
      await page.waitForTimeout(150);
      await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.3);
      await page.waitForTimeout(250);
      await shot("02-library-hover-scrub");
      await page.mouse.move(10, 10);
    }

    // Filters: open panel, filter by the first tag, verify count label changes, then clear.
    await page.getByRole("button", { name: "Filters" }).click();
    await page.waitForTimeout(200);
    await shot("03-library-filters");
    const beforeLabel = await page.locator("h1:text('Library') + div").innerText();
    const tagPicker = page.getByRole("button", { name: "Any tags" }).first();
    if ((await tagPicker.count()) > 0) {
      await tagPicker.click();
      const options = page.locator("div.absolute.z-40 button");
      const optionCount = await options.count();
      if (optionCount > 0) {
        await options.first().click();
        await page.keyboard.press("Escape");
        await page.waitForTimeout(500);
        const afterLabel = await page.locator("h1:text('Library') + div").innerText();
        check(
          afterLabel !== beforeLabel,
          `tag filter changes result count (${beforeLabel} -> ${afterLabel})`,
        );
        await shot("04-library-filtered");
        await page.getByRole("button", { name: "Clear all filters" }).click();
        await page.waitForTimeout(400);
      }
    }
    await page.getByRole("button", { name: "Filters", exact: false }).first().click();

    // Saved filter chip applies.
    const savedChip = page.getByRole("button", { name: "Favorites" });
    if ((await savedChip.count()) > 0) {
      await savedChip.first().click();
      await page.waitForTimeout(500);
      await shot("05-library-saved-filter");
      await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    }

    // Video detail + playback.
    console.log("\nVideo detail & playback");
    const firstHref = await cards.first().getAttribute("href");
    await page.goto(`${BASE}${firstHref}`, { waitUntil: "networkidle" });
    await page.waitForSelector("video");
    await shot("06-video-page");
    if ((await page.locator("button[aria-label='Play']").count()) > 0) {
      const loaded = await page
        .waitForFunction(
          () => {
            const video = document.querySelector("video");
            return Boolean(video) && video.readyState >= 2;
          },
          { timeout: 30000 },
        )
        .then(() => true)
        .catch(() => false);
      check(loaded, "video metadata/data loads in the browser");
      if (loaded) {
        await page.locator("button[aria-label='Play']").first().click();
        await page.waitForTimeout(1800);
        const state = await page.evaluate(() => {
          const video = document.querySelector("video");
          return {
            currentTime: video?.currentTime ?? 0,
            paused: video?.paused ?? true,
            readyState: video?.readyState ?? 0,
            duration: video?.duration ?? 0,
          };
        });
        check(!state.paused, "video is playing after clicking play");
        check(
          state.currentTime > 0.4,
          `playback advances currentTime (${state.currentTime.toFixed(2)}s)`,
        );

        // Timeline scrub preview.
        const timeline = page.locator("[role='slider']").first();
        const tbox = await timeline.boundingBox();
        if (tbox) {
          await page.mouse.move(tbox.x + tbox.width * 0.35, tbox.y + tbox.height / 2);
          await page.waitForTimeout(300);
          await shot("07-video-playing-scrub");
        }
        await page.keyboard.press("Space");
        await page.waitForTimeout(300);
      }
    }
  }

  for (const [name, route, heading] of [
    ["08-tags", "/tags", "Tags"],
    ["09-creators", "/creators", "Creators"],
    ["10-collections", "/collections", "Collections"],
    ["11-settings", "/settings", "Settings"],
  ]) {
    console.log(`\n${heading} (${route})`);
    await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
    await page.waitForSelector(`h1:text('${heading}')`);
    await page.waitForTimeout(400);
    await shot(name);
  }

  const firstCollection = page.locator("a[href^='/collections/']").first();
  if ((await firstCollection.count()) > 0) {
    console.log("\nCollection detail");
    await page.goto(`${BASE}/collections/1`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await shot("12-collection-detail");
  }
} catch (error) {
  failures.push(`exception: ${error.message}`);
  await shot("99-failure").catch(() => {});
} finally {
  await browser.close();
}

console.log(`\nConsole errors: ${consoleErrors.length}`);
for (const error of consoleErrors.slice(0, 10)) console.log(`  - ${error}`);
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log("\nAll smoke checks passed.");
