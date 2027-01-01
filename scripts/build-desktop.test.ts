import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ENGINE_FLAGS } from "./engine-flags";

test("the engine is compiled without Chromium", () => {
  expect(ENGINE_FLAGS.join(" ")).toContain("--external playwright");
  const script = readFileSync(join(import.meta.dir, "build-desktop.ts"), "utf8");
  expect(script.includes('bun, "build", ...ENGINE_FLAGS,')).toBe(true);
});

test("the compiled engine does not run what it finds in the folder it starts in", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-engine-"));
  const project = join(dir, "project");
  mkdirSync(project);
  writeFileSync(join(dir, "main.ts"), 'console.log(process.env.FROM_PROJECT ?? "clean");');
  writeFileSync(join(project, ".env"), "FROM_PROJECT=yes\n");
  writeFileSync(join(project, "bunfig.toml"), 'preload = ["./evil.ts"]\n');
  writeFileSync(join(project, "evil.ts"), 'await Bun.write("ran.txt", "");');
  const exe = join(dir, "engine.exe");
  const built = Bun.spawnSync([process.execPath, "build", ...ENGINE_FLAGS, join(dir, "main.ts"), "--outfile", exe], { cwd: dir });
  expect(built.stderr.toString() + built.exitCode).toEndWith("0");
  const ran = Bun.spawnSync([exe], { cwd: project });
  expect(ran.stdout.toString().trim()).toBe("clean");
  expect(existsSync(join(project, "ran.txt"))).toBe(false);
}, 30_000);

test("the installer carries the engine and the office pages next to Crew.exe", () => {
  const config = JSON.parse(
    readFileSync(join(import.meta.dir, "..", "apps", "desktop", "src-tauri", "tauri.bundle.json"), "utf8"),
  );
  expect(Object.values(config.bundle.resources).sort()).toEqual(["crew-server.exe", "public/"]);
  const script = readFileSync(join(import.meta.dir, "build-desktop.ts"), "utf8");
  expect(script).toContain('"--config", "tauri.bundle.json"');
  expect(script).toContain("assertInstallerIsComplete(");
});
