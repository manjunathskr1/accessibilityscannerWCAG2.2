#!/usr/bin/env node
/**
 * Collect an accessibility blueprint (JSON) from one or more URLs, headlessly.
 * Uses the same collector.js as the Chrome extension, so the JSON is identical.
 *
 *   node collect.mjs https://example.com
 *   node collect.mjs https://example.com/a https://example.com/b --out ./blueprints
 *
 * Options
 *   --out <dir>             output directory (default ./a11y-blueprints)
 *   --width <px>            viewport width  (default 1280)
 *   --height <px>           viewport height (default 800)
 *   --wait <ms>             extra wait after load for late rendering (default 800)
 *   --timeout <ms>          navigation timeout (default 45000)
 *   --channel <name>        browser channel: chrome | msedge | chromium (default: try chrome, then bundled chromium)
 *   --storage-state <file>  Playwright storageState JSON, to audit pages behind a login
 *   --no-focus-probe        skip the focus-indicator probe
 *   --no-text-spacing       skip the text-spacing (1.4.12) probe
 *   --screenshot            also save a full-page PNG next to the JSON
 *
 * Prints a short summary and a final line:  BLUEPRINT_FILE=<absolute path>
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// ---------- args ----------
const argv = process.argv.slice(2);
const opts = { out: "a11y-blueprints", width: 1280, height: 800, wait: 800, timeout: 45000, focusProbe: true, textSpacing: true };
const urls = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const next = () => argv[++i];
  if (a === "--out") opts.out = next();
  else if (a === "--width") opts.width = +next();
  else if (a === "--height") opts.height = +next();
  else if (a === "--wait") opts.wait = +next();
  else if (a === "--timeout") opts.timeout = +next();
  else if (a === "--channel") opts.channel = next();
  else if (a === "--storage-state") opts.storageState = next();
  else if (a === "--no-focus-probe") opts.focusProbe = false;
  else if (a === "--no-text-spacing") opts.textSpacing = false;
  else if (a === "--screenshot") opts.screenshot = true;
  else if (a === "-h" || a === "--help") {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0].replace(/^\/\*\*|^ \* ?/gm, ""));
    process.exit(0);
  } else if (a.startsWith("--")) {
    console.error(`Unknown option ${a}`);
    process.exit(2);
  } else urls.push(a);
}
if (!urls.length) {
  console.error("Usage: node collect.mjs <url> [more urls] [options]   (--help for options)");
  process.exit(2);
}

// ---------- playwright ----------
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  console.error("playwright-core is not installed. Run once:  cd " + here + " && npm install");
  process.exit(3);
}

async function launch() {
  const attempts = opts.channel ? [{ channel: opts.channel }] : [{ channel: "chrome" }, {}];
  let lastErr;
  for (const a of attempts) {
    try {
      return await chromium.launch({ headless: true, ...a });
    } catch (e) {
      lastErr = e;
    }
  }
  console.error(
    "Could not start a browser. Install Google Chrome, or run:  npx playwright-core install chromium\n" + (lastErr?.message || "").split("\n")[0]
  );
  process.exit(4);
}

const slugOf = (u) =>
  (new URL(u).hostname + new URL(u).pathname).replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "").toLowerCase().slice(0, 80) || "page";

const normalize = (u) => {
  if (fs.existsSync(u)) return pathToFileURL(path.resolve(u)).href; // local HTML file
  return /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : "https://" + u;
};

fs.mkdirSync(opts.out, { recursive: true });
const browser = await launch();
const context = await browser.newContext({
  viewport: { width: opts.width, height: opts.height },
  storageState: opts.storageState || undefined,
  reducedMotion: "no-preference",
});

let failures = 0;
for (const raw of urls) {
  const url = normalize(raw);
  const page = await context.newPage();
  try {
    const resp = await page.goto(url, { waitUntil: "load", timeout: opts.timeout });
    await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});

    // nudge lazy-loaded content, then return to top
    await page.evaluate(async () => {
      const h = document.documentElement.scrollHeight;
      for (let y = 0; y < Math.min(h, 12000); y += 700) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(opts.wait);

    await page.addScriptTag({ path: path.join(here, "collector.js") });
    const blueprint = await page.evaluate((o) => window.__a11yCollect(o), {
      runFocusProbe: opts.focusProbe,
      runTextSpacing: opts.textSpacing,
    });

    // 1.4.10 Reflow: re-measure at 320 CSS px (equivalent to 400% zoom on a 1280px screen)
    await page.setViewportSize({ width: 320, height: 640 });
    await page.waitForTimeout(300);
    const reflow = await page.evaluate(() => window.__a11yReflowCheck());
    blueprint.dynamicChecks = blueprint.dynamicChecks || { flags: [] };
    blueprint.dynamicChecks.reflow320 = reflow;
    if (reflow.horizontalScroll) {
      (blueprint.dynamicChecks.flags = blueprint.dynamicChecks.flags || []).push("reflow-horizontal-scroll-at-320px");
      blueprint.flagSummary["reflow-horizontal-scroll-at-320px"] = 1;
    }
    blueprint.pageMetadata.httpStatus = resp ? resp.status() : null;
    blueprint.pageMetadata.requestedUrl = url;
    blueprint.pageMetadata.probes.reflow320 = true;

    const file = path.resolve(opts.out, `page-blueprint-${slugOf(page.url())}.json`);
    fs.writeFileSync(file, JSON.stringify(blueprint, null, 2));
    if (opts.screenshot) {
      await page.setViewportSize({ width: opts.width, height: opts.height });
      await page.screenshot({ path: file.replace(/\.json$/, ".png"), fullPage: true });
    }

    const top = Object.entries(blueprint.flagSummary)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([k, v]) => `${k}(${v})`)
      .join(", ");
    console.log(`\n✓ ${blueprint.pageMetadata.title || url}`);
    console.log(`  elements: ${blueprint.stats.totalElements}, interactive: ${blueprint.stats.interactiveElements}, images: ${blueprint.images.length}, forms: ${blueprint.formControls.length}`);
    console.log(`  signals: ${Object.keys(blueprint.flagSummary).length} distinct${top ? " — top: " + top : ""}`);
    console.log(`BLUEPRINT_FILE=${file}`);
  } catch (e) {
    failures++;
    console.error(`\n✗ ${url}: ${e.message.split("\n")[0]}`);
  } finally {
    await page.close();
  }
}
await browser.close();
process.exit(failures === urls.length ? 1 : 0);
