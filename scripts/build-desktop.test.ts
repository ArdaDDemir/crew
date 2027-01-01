import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("sidecar compile marks playwright external so Chromium is not bundled", () => {
  const src = readFileSync(join(import.meta.dir, "build-desktop.ts"), "utf8");
  expect(src).toMatch(/"--external",\s*"playwright"/);
});

test("the installer carries the engine and the office pages next to Crew.exe", () => {
  const config = JSON.parse(
    readFileSync(join(import.meta.dir, "..", "apps", "desktop", "src-tauri", "tauri.bundle.json"), "utf8"),
  );
  expect(Object.values(config.bundle.resources).sort()).toEqual(["crew-server.exe", "public/"]);
  const script = readFileSync(join(import.meta.dir, "build-desktop.ts"), "utf8");
  expect(script).toContain('"--config", "tauri.bundle.json"');
  expect(script).toContain("assertInstallerIsComplete(");
});
