import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, posix } from "node:path";
import { pageScripts } from "./page-scripts.ts";

const publicDir = join(import.meta.dir, "..", "public");
const read = (path: string) => readFile(join(publicDir, path), "utf8");

test("the page loads every script we ship", async () => {
  const loaded = (await pageScripts(read)).map((s) => s.path).sort();
  const shipped = readdirSync(publicDir, { recursive: true })
    .map((f) => String(f).replace(/\\/g, "/"))
    .filter((f) => f.endsWith(".js"))
    .sort();
  expect(loaded).toEqual(shipped);
});

test("each part of the office stays small enough to read in one sitting", async () => {
  const office = (await pageScripts(read)).filter((s) => dirname(s.path) === "office" || s.path === "app.js");
  const long = office.filter((s) => s.text.split("\n").length > 600).map((s) => s.path);
  expect(long).toEqual([]);
});

test("a name imported from another part is exported there", async () => {
  const scripts = new Map((await pageScripts(read)).map((s) => [s.path, s.text]));
  const missing: string[] = [];
  for (const [path, text] of scripts) {
    for (const [, names, from] of text.matchAll(/^import \{([^}]*)\} from "(\.[^"]+)";/gm)) {
      const target = posix.join(posix.dirname(path), from!);
      for (const name of names!.split(",").map((n) => n.trim().split(/\s+as\s+/)[0]!).filter(Boolean)) {
        const found = new RegExp(`^export (async )?(function|const|let|class) ${name}\\b`, "m").test(scripts.get(target) ?? "");
        if (!found) missing.push(`${path}: ${name} from ${target}`);
      }
    }
  }
  expect(missing).toEqual([]);
});

test("every request of the page goes through the one place that adds the key", async () => {
  const talks = (await pageScripts(read)).filter((s) => /\bfetch\(|new (EventSource|XMLHttpRequest|WebSocket)|sendBeacon|\.(src|href) = [`"']\/api/.test(s.text));
  expect(talks.map((s) => s.path).sort()).toEqual(["office/api.js", "office/key.js"]);
});
