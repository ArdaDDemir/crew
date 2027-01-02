import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { hardDenyUrl } from "@crew/core";
import type { BrowserDriver } from "./browser";

type PwPage = {
  goto(url: string): Promise<unknown>;
  url(): string;
  title(): Promise<string>;
  locator(sel: string): {
    innerText(): Promise<string>;
    click(): Promise<unknown>;
    fill(text: string): Promise<unknown>;
  };
  screenshot(opts: { path: string }): Promise<unknown>;
};

type PwModule = {
  chromium: {
    launchPersistentContext: (
      dir: string,
      opts: { headless: boolean },
    ) => Promise<{
      pages: () => PwPage[];
      newPage: () => Promise<PwPage>;
    }>;
  };
};

const CHROMIUM = "bunx playwright install chromium";

const unavailable = (dir: string, commands: string, err?: unknown) =>
  new Error(`browser unavailable. Run once in ${dir}: ${commands}${err ? ` (${err instanceof Error ? err.message : err})` : ""}`);

/**
 * The package is a part of Crew's source. For Crew.exe you install it in the folder with the profiles.
 * Never by its name alone: a compiled engine looks for that in the folder it was started in, and above.
 */
function packageDir(profiles: string): string {
  const dir = [join(import.meta.dir, ".."), profiles].find((at) => existsSync(join(at, "node_modules", "playwright", "index.mjs")));
  if (dir) return dir;
  // without its own package.json, the install would go to a folder above that has one
  const own = join(profiles, "package.json");
  if (!existsSync(own)) writeFileSync(own, "{}\n");
  throw unavailable(profiles, `bun add playwright, then ${CHROMIUM}`);
}

export function lazyPlaywrightBrowser(profileDir: string): BrowserDriver {
  let page: PwPage | undefined;
  const ensure = async (): Promise<PwPage> => {
    if (page) return page;
    mkdirSync(profileDir, { recursive: true });
    const dir = packageDir(dirname(profileDir));
    try {
      const pw = (await import(pathToFileURL(join(dir, "node_modules", "playwright", "index.mjs")).href)) as PwModule;
      const ctx = await pw.chromium.launchPersistentContext(profileDir, { headless: true });
      page = ctx.pages()[0] ?? (await ctx.newPage());
    } catch (err) {
      throw unavailable(dir, CHROMIUM, err);
    }
    return page;
  };
  return {
    async goto(url: string) {
      if (hardDenyUrl(url)) throw new Error(`denied url: ${url}`);
      const p = await ensure();
      await p.goto(url);
      return { url: p.url(), title: await p.title() };
    },
    async snapshot() {
      const p = await ensure();
      const text = (await p.locator("body").innerText()).slice(0, 8000);
      return `url: ${p.url()}\ntitle: ${await p.title()}\n${text}`;
    },
    async click(ref: string) {
      const p = await ensure();
      await p.locator(ref).click();
      return { url: p.url(), title: await p.title() };
    },
    async type(ref: string, text: string) {
      const p = await ensure();
      await p.locator(ref).fill(text);
      return `typed into ${ref}`;
    },
    async screenshot(filePath: string) {
      const p = await ensure();
      await p.screenshot({ path: filePath });
    },
  };
}
