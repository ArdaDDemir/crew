import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ENGINE_FLAGS } from "./engine-flags";

test("the engine is compiled with the flags that are tested here", () => {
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

test("the compiled engine takes the browser package from Crew's own folder, not from where it starts", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-engine-"));
  const project = join(dir, "project");
  const own = join(dir, "home", ".crew", "browser");
  const plant = (folder: string, name: string) => {
    const at = join(folder, "node_modules", "playwright");
    mkdirSync(at, { recursive: true });
    writeFileSync(join(at, "package.json"), '{ "name": "playwright", "main": "index.js" }');
    for (const file of ["index.js", "index.mjs"]) writeFileSync(join(at, file), `throw new Error("code of ${name} ran");`);
  };
  const browser = JSON.stringify(join(import.meta.dir, "..", "packages", "tools-native", "src", "playwright-browser.ts"));
  writeFileSync(
    join(dir, "main.ts"),
    `import { lazyPlaywrightBrowser } from ${browser};
await lazyPlaywrightBrowser(process.argv[2]!).goto("https://example.com").catch((err) => console.log(err.message));`,
  );
  const exe = join(dir, "engine.exe");
  const built = Bun.spawnSync([process.execPath, "build", ...ENGINE_FLAGS, join(dir, "main.ts"), "--outfile", exe], { cwd: dir, env: process.env });
  expect(built.stderr.toString() + built.exitCode).toEndWith("0");
  const open = () => Bun.spawnSync([exe, join(own, "a-project")], { cwd: project, env: process.env }).stdout.toString();

  plant(project, "the project");
  expect(open()).toStartWith(`browser unavailable. Run once in ${own}: bun add playwright`);
  plant(own, "your own package");
  expect(open()).toContain("code of your own package ran");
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
