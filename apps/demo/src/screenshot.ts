/** bun run apps/demo/src/screenshot.ts — drives the demo in a browser, writes docs/assets/hero.png */
import { join } from "node:path";
import { chromium } from "playwright";
import { DEMO_PROMPT, startDemo } from "./demo";

const out = process.argv[2] ?? join(import.meta.dir, "..", "..", "..", "docs", "assets", "hero.png");

const { server, url } = startDemo({ port: 0, delayMs: 50 });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1040 },
    deviceScaleFactor: 2,
  });
  const problems: string[] = [];
  page.on("pageerror", (err) => problems.push(`page error: ${err.message}`));
  page.on("response", (res) => {
    if (res.status() >= 400) problems.push(`${res.status()} ${res.url()}`);
  });

  await page.goto(url, { waitUntil: "domcontentloaded" });
  const composer = page.locator("#pane-0 textarea");
  await composer.fill(DEMO_PROMPT);
  await composer.press("Enter");
  await page.getByText("will wait for your next message").waitFor({ timeout: 20_000 });
  // a temp path says nothing to a reader
  await page.locator("#app-cwd").evaluate((el) => (el.textContent = "~/projects/landing"));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: out });
  console.log(`wrote ${out}`);
  if (problems.length) throw new Error(problems.join("\n"));
} finally {
  await browser.close();
  server.stop(true);
}
