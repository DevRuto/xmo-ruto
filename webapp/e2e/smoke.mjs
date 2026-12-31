import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

/**
 * Browser smoke test against a running xmo-ruto server (uses the installed Edge/Chrome).
 * Usage: XMO_BASE_URL=http://127.0.0.1:8420 node e2e/smoke.mjs
 * Screenshots are written to e2e/screenshots/.
 */
const BASE = process.env.XMO_BASE_URL || "http://127.0.0.1:8420";
const E2E_USER = process.env.XMO_E2E_USER || "admin";
const E2E_PASSWORD = process.env.XMO_E2E_PASSWORD || "ruto";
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

async function authenticate() {
  const statusRes = await fetch(`${BASE}/api/auth/status`);
  const status = await statusRes.json();
  const endpoint = status.setupRequired ? "/api/auth/setup" : "/api/auth/login";
  const res = await fetch(`${BASE}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: E2E_USER, password: E2E_PASSWORD }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      `Auth ${endpoint} failed (${res.status}): ${text}. Set XMO_E2E_USER/XMO_E2E_PASSWORD to an existing account (default admin/ruto).`,
    );
  }
  const setCookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [res.headers.get("set-cookie")].filter(Boolean);
  const raw = setCookies
    .map((value) => value.split(";")[0])
    .find((value) => value.startsWith("xmo_session="));
  if (!raw) throw new Error("Server did not return a session cookie");
  const value = decodeURIComponent(raw.slice("xmo_session=".length));
  await context.addCookies([{ name: "xmo_session", value, url: BASE }]);
}

try {
  await authenticate();

  // ---------------------------------------------------------------- Home
  console.log(`\nHome (${BASE}/)`);
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.waitForSelector("h1");
  const hasVideos = (await page.locator("a[href^='/videos/']").count()) > 0;
  await page.waitForTimeout(500);
  await shot("00-home");

  if (!hasVideos) {
    console.log("  (no videos indexed — skipping home/library/video checks)");
  } else {
    const homeCards = page.locator("a[href^='/videos/']");
    check((await homeCards.count()) >= 1, `home renders ${await homeCards.count()} piece card(s)`);
    check((await page.locator("h2:text('Random')").count()) > 0, "home has a Random section");
    const firstBox = await homeCards.first().boundingBox();
    if (firstBox) {
      await page.mouse.move(
        firstBox.x + firstBox.width * 0.25,
        firstBox.y + firstBox.height * 0.45,
      );
      await page.waitForTimeout(120);
      await page.mouse.move(
        firstBox.x + firstBox.width * 0.72,
        firstBox.y + firstBox.height * 0.45,
      );
      await page.waitForTimeout(300);
      await shot("01-home-hover-scrub");
      await page.mouse.move(10, 10);
    }
    // Scroll to the folders ("rooms") section.
    await page.evaluate(() => {
      const main = document.querySelector(".h-full.overflow-y-auto");
      if (main) main.scrollTo({ top: main.scrollHeight });
    });
    await page.waitForTimeout(500);
    await shot("02-home-folders");

    // Blur previews toggle.
    const blurButton = page.getByRole("button", { name: "Blur previews until hovered" });
    if ((await blurButton.count()) > 0) {
      await blurButton.first().click();
      await page.waitForTimeout(250);
      const blurOn = await page.evaluate(() => document.documentElement.dataset.blur);
      check(blurOn === "on", "blur-previews toggle sets html[data-blur=on]");
      await shot("03-home-blurred");
      await page.getByRole("button", { name: "Blur previews until hovered" }).first().click();
    }

    // Shuffle changes the random row (no assertion on content, just no errors).
    const shuffle = page.getByRole("button", { name: "Reshuffle" });
    if ((await shuffle.count()) > 0) {
      await shuffle.first().click();
      await page.waitForTimeout(400);
    }

    // ------------------------------------------------------------ Library
    console.log("\nLibrary (/library)");
    await page.goto(`${BASE}/library`, { waitUntil: "networkidle" });
    await page.waitForSelector("h1:text('Library')");
    const cards = page.locator("a[href^='/videos/']");
    const count = await cards.count();
    check(count >= 1, `renders ${count} video card(s)`);
    await page.waitForTimeout(500);
    await shot("10-library");

    // Rail: two states — expanded <-> icons only, animated width, logo in the fixed top bar.
    const logoBefore = await page.locator("header a[title='xmo-ruto — home']").boundingBox();
    await page.getByRole("button", { name: "Collapse menu" }).first().click();
    await page.waitForTimeout(450);
    await shot("11-rail-mini");
    const logoAfter = await page.locator("header a[title='xmo-ruto — home']").boundingBox();
    check(
      Boolean(
        logoBefore &&
          logoAfter &&
          Math.abs(logoBefore.x - logoAfter.x) < 1 &&
          Math.abs(logoBefore.y - logoAfter.y) < 1,
      ),
      "logo stays put when the rail collapses",
    );
    const expandBtn = page.getByRole("button", { name: "Expand menu" });
    check((await expandBtn.count()) > 0, "hamburger collapses the rail to icons only");
    await expandBtn.first().click();
    await page.waitForTimeout(450);
    check(
      (await page.getByRole("button", { name: "Collapse menu" }).count()) > 0,
      "hamburger expands the rail back to full",
    );
    check(
      (await page.getByRole("button", { name: "Open navigation" }).count()) === 0,
      "no hidden rail state / floating menu on desktop",
    );

    // Filters: open panel, filter by the first tag, verify count label changes, then clear.
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await page.waitForTimeout(250);
    await shot("14-library-filters");
    const beforeLabel = await page.locator("h1:text('Library') + div").innerText();
    const tagPicker = page.getByRole("button", { name: "Any tags" }).first();
    if ((await tagPicker.count()) > 0) {
      await tagPicker.click();
      const options = page.locator("div.absolute.z-40 button");
      if ((await options.count()) > 0) {
        await options.first().click();
        await page.keyboard.press("Escape");
        await page.waitForTimeout(500);
        const afterLabel = await page.locator("h1:text('Library') + div").innerText();
        check(
          afterLabel !== beforeLabel,
          `tag filter changes result count (${beforeLabel} -> ${afterLabel})`,
        );
        await shot("15-library-filtered");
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
      await shot("16-library-saved-filter");
    }

    // ------------------------------------------------------ Video + player
    console.log("\nVideo detail & playback");
    const firstHref = `/videos/${(await cards.first().getAttribute("href")).split("/").pop()}`;
    await page.goto(`${BASE}${firstHref}`, { waitUntil: "networkidle" });
    await page.waitForSelector("video");
    await shot("20-video-page");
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
          };
        });
        check(!state.paused, "video is playing after clicking play");
        check(
          state.currentTime > 0.4,
          `playback advances currentTime (${state.currentTime.toFixed(2)}s)`,
        );

        const timeline = page.locator("[role='slider']").first();
        const tbox = await timeline.boundingBox();
        if (tbox) {
          await page.mouse.move(tbox.x + tbox.width * 0.35, tbox.y + tbox.height / 2);
          await page.waitForTimeout(300);
          await shot("21-video-playing-scrub");
        }
        await page.keyboard.press("Space");
        await page.waitForTimeout(300);
      }
    }
  }

  // -------------------------------------------------------- Other pages
  for (const [name, route, heading] of [
    ["30-tags", "/tags", "Tags"],
    ["31-creators", "/creators", "Creators"],
    ["32-collections", "/collections", "Collections"],
    ["33-settings", "/settings", "Settings"],
  ]) {
    console.log(`\n${heading} (${route})`);
    await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
    await page.waitForSelector(`h1:text('${heading}')`);
    await page.waitForTimeout(400);
    await shot(name);
  }

  await page.goto(`${BASE}/collections`, { waitUntil: "networkidle" });
  const firstCollection = page.locator("a[href^='/collections/']").first();
  if ((await firstCollection.count()) > 0) {
    console.log("\nCollection detail");
    const href = await firstCollection.getAttribute("href");
    await page.goto(`${BASE}${href}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await shot("34-collection-detail");
  }

  // ------------------------------------------------------- Mobile drawer
  console.log("\nMobile navigation drawer");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/library`, { waitUntil: "networkidle" });
  await page.waitForSelector("h1:text('Library')");
  const hamburger = page.getByRole("button", { name: "Open navigation" });
  check((await hamburger.count()) > 0, "mobile top bar exposes the hamburger");
  const drawerRight = () =>
    page.evaluate(() => {
      const el = document.querySelector("[data-drawer]");
      return el ? el.getBoundingClientRect().right : 999;
    });
  const drawerLeft = () =>
    page.evaluate(() => {
      const el = document.querySelector("[data-drawer]");
      return el ? el.getBoundingClientRect().left : 999;
    });
  check((await drawerRight()) <= 1, "drawer starts off-screen");
  await hamburger.click();
  await page.waitForTimeout(120);
  await shot("40-mobile-drawer-opening");
  await page.waitForTimeout(400);
  check(Math.abs(await drawerLeft()) <= 1, "drawer slides in from the left");
  await shot("41-mobile-drawer-open");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(120);
  await shot("42-mobile-drawer-closing");
  await page.waitForTimeout(400);
  check((await drawerRight()) <= 1, "drawer slides out and closes on Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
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
