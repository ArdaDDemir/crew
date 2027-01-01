/** bun run apps/demo/src/screenshot.ts — drives the demo in a browser, writes the pictures of the README */
import { rmSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Page } from "playwright";
import { DEMO_PROMPT, startDemo } from "./demo";

const assets = process.argv[2] ?? join(import.meta.dir, "..", "..", "..", "docs", "assets");

type FloorWindow = {
  __floorGame: { debugState(): { members: { pose: string }[]; notes: unknown[]; bubbles: string[] } };
};

/** A time zone where it is that hour now, so that the sky, the clock, and the messages agree. */
function zoneAt(hour: number): string {
  const ahead = ((hour - new Date().getUTCHours() + 36) % 24) - 12;
  return `Etc/GMT${ahead > 0 ? "-" : "+"}${Math.abs(ahead)}`; // these names have the sign the other way round
}

const browser = await chromium.launch({ channel: "chrome" });

/** Gives the demo team its job at that hour. `delayMs` is how long the scripted model thinks. */
async function office(opts: { hour: number; height: number; delayMs: number }, shoot: (page: Page) => Promise<unknown>) {
  const { server, link, cwd } = startDemo({ port: 0, delayMs: opts.delayMs });
  const page = await browser.newPage({
    viewport: { width: 1440, height: opts.height },
    deviceScaleFactor: 2,
    timezoneId: zoneAt(opts.hour),
  });
  const problems: string[] = [];
  page.on("pageerror", (err) => problems.push(`page error: ${err.message}`));
  page.on("response", (res) => {
    if (res.status() >= 400) problems.push(`${res.status()} ${res.url()}`);
  });
  try {
    await page.goto(link, { waitUntil: "domcontentloaded" });
    // a temp path says nothing to a reader
    await page.locator("#app-cwd").evaluate((el) => (el.textContent = "~/projects/landing"));
    const composer = page.locator("#pane-0 textarea");
    await composer.fill(DEMO_PROMPT);
    await composer.press("Enter");
    await shoot(page);
    // until then the engine writes to its folder, which is removed below
    await page.getByText("will wait for your next message").waitFor({ timeout: 20_000 });
    if (problems.length) throw new Error(problems.join("\n"));
  } finally {
    await page.close();
    server.stop(true);
    rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

await Promise.all([
  office({ hour: 10, height: 880, delayMs: 900 }, async (page) => {
    await page.getByText("will wait for your next message").waitFor({ timeout: 20_000 });
    // the first two to speak are quiet again, so the room is in view
    await page.waitForFunction(() => (window as unknown as FloorWindow).__floorGame.debugState().bubbles.length === 2);
    await page.screenshot({ path: join(assets, "hero.png") });
  }),
  office({ hour: 22, height: 720, delayMs: 900 }, async (page) => {
    await page.getByRole("button", { name: "Make the floor bigger" }).click();
    await page.waitForFunction(() => {
      const { members, notes } = (window as unknown as FloorWindow).__floorGame.debugState();
      return members.filter((m) => m.pose === "working").length === 2 && notes.length === 0;
    });
    await page.waitForTimeout(500); // the last words of the lead are still being typed
    await page.locator("#floor").screenshot({ path: join(assets, "night.png") });
  }),
]);
await browser.close();
console.log(`wrote hero.png and night.png to ${assets}`);
