import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { defaultHome } from "../apps/web/src/config";

test("a test has a home folder of its own, so it cannot read your key or change your settings", () => {
  expect(defaultHome()).toStartWith(tmpdir());
  // on Linux `homedir()` still answers with yours, so only defaultHome may ask it
  const root = resolve(import.meta.dir, "..");
  const files = [...new Bun.Glob("{apps,packages}/*/src/**/*.ts").scanSync(root)];
  const asking = files.filter((file) => readFileSync(join(root, file), "utf8").includes("homedir()"));
  expect(asking.map((file) => file.replaceAll("\\", "/"))).toEqual(["apps/web/src/config.ts"]);
});
