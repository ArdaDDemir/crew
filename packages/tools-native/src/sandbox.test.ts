import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nativeTools, windowsSandbox } from "./tools";

const onWindows = test.if(process.platform === "win32");

function office() {
  const dir = mkdtempSync(join(tmpdir(), "crew-sandbox-"));
  const [project, home, beside] = ["project", "home", "beside"].map((name) => join(dir, name)) as [string, string, string];
  for (const folder of [join(project, ".crew"), join(project, ".git", "hooks"), join(home, ".crew"), beside]) mkdirSync(folder, { recursive: true });
  writeFileSync(join(home, ".crew", "config.json"), "sample-key");
  writeFileSync(join(project, ".crew", "permissions.json"), "mine");
  writeFileSync(join(project, ".git", "config"), "[core]\n");
  writeFileSync(join(project, "a.txt"), "before");
  const shell = nativeTools({ sandbox: windowsSandbox({ home }) }).find((tool) => tool.name === "shell")!;
  const run = (command: string, outside = false) => shell.execute({ command }, { workspaceRoot: project, outside });
  return { dir, project, home, beside, run };
}

onWindows("a command works in the project and cannot write beside it", async () => {
  const { project, beside, run } = office();
  expect(await run("echo after> a.txt && type a.txt")).toStartWith("exit 0\nafter");
  const refused = await run("echo x> ..\\beside\\b.txt");
  expect(refused).toContain("Access is denied");
  expect(refused).toContain("outside: true");
  expect(existsSync(join(beside, "b.txt"))).toBe(false);
  await run("echo x> ..\\beside\\b.txt", true); // the owner said yes
  expect(existsSync(join(beside, "b.txt"))).toBe(true);
  expect(readFileSync(join(project, "a.txt"), "utf8")).toStartWith("after");
}, 30_000);

onWindows("a program in the sandbox can start others, read what they print, and use a temporary file", async () => {
  const { project, run } = office();
  writeFileSync(
    join(project, "t.js"),
    'const fs=require("fs"),p=require("path").join(require("os").tmpdir(),"t");fs.writeFileSync(p,"ok");console.log(fs.readFileSync(p,"utf8"),require("child_process").execSync("echo child").toString())',
  );
  expect(await run(`"${process.execPath}" t.js`)).toMatch(/^exit 0\nok child/);
  expect(await run("exit 7")).toBe("exit 7");
}, 30_000);

onWindows("Crew's keys cannot be read, and what starts programs later cannot be changed or replaced", async () => {
  const { project, run } = office();
  expect(await run("type ..\\home\\.crew\\config.json")).not.toContain("sample-key");
  await run("echo x> .git\\hooks\\pre-commit");
  await run("del /f .git\\config & ren .crew old & ren .git old & echo x> .crew\\permissions.json");
  expect(existsSync(join(project, ".git", "hooks", "pre-commit"))).toBe(false);
  expect(readFileSync(join(project, ".git", "config"), "utf8")).toBe("[core]\n");
  expect(readFileSync(join(project, ".crew", "permissions.json"), "utf8")).toBe("mine");
}, 30_000);

onWindows("Bun does not start an install that it could not finish", async () => {
  const { project, run } = office();
  writeFileSync(join(project, "package.json"), '{"workspaces":["packages/*"]}');
  expect(await run("cd . && bun install")).toStartWith("Not started");
  expect(await run("echo bun test")).toStartWith("exit 0");
  writeFileSync(join(project, "package.json"), "{}");
  expect(await run("echo bun install")).toStartWith("exit 0");
});

onWindows("a link in the project does not open the folder that it leads to", async () => {
  const { project, beside, run } = office();
  writeFileSync(join(beside, "mine.txt"), "mine");
  symlinkSync(beside, join(project, "link"), "junction");
  await run("echo x> link\\mine.txt & echo x> link\\new.txt");
  expect(readFileSync(join(beside, "mine.txt"), "utf8")).toBe("mine");
  expect(existsSync(join(beside, "new.txt"))).toBe(false);
}, 30_000);

onWindows("a project that has the home folder in it is refused", async () => {
  const { dir, home } = office();
  await expect(windowsSandbox({ home })!.run("echo x", { cwd: dir, timeoutMs: 5000 })).rejects.toThrow("home folder");
});

// Windows would run your own programs in the project at the low level too
onWindows("when Crew ends, the project has its normal level again", () => {
  const { project, home } = office();
  const script = join(home, "once.ts");
  writeFileSync(
    script,
    `import { windowsSandbox } from ${JSON.stringify(join(import.meta.dir, "tools.ts"))};
await windowsSandbox({ home: ${JSON.stringify(home)} })!.run("echo made> made.txt", { cwd: ${JSON.stringify(project)}, timeoutMs: 20000 });
console.log(Bun.spawnSync(["icacls", ${JSON.stringify(project)}], { env: process.env }).stdout.toString().includes("Low Mandatory"));
process.exit(0);`,
  );
  const ran = Bun.spawnSync([process.execPath, script], { cwd: home, env: process.env });
  expect(ran.stdout.toString().trim()).toBe("true");
  const levels = ["", "made.txt"].map((name) => Bun.spawnSync(["icacls", join(project, name)], { env: process.env }).stdout.toString());
  expect(levels.join("")).not.toContain("Low Mandatory");
}, 30_000);

onWindows("a Crew that was ended from outside leaves a note, and the next one raises the project again", async () => {
  const { project, home } = office();
  const script = join(home, "killed.ts");
  writeFileSync(
    script,
    `import { windowsSandbox } from ${JSON.stringify(join(import.meta.dir, "tools.ts"))};
await windowsSandbox({ home: ${JSON.stringify(home)} })!.run("echo made> made.txt", { cwd: ${JSON.stringify(project)}, timeoutMs: 20000 });
process.kill(process.pid, "SIGKILL");`,
  );
  Bun.spawnSync([process.execPath, script], { cwd: home, env: process.env });
  const isLow = () => Bun.spawnSync(["icacls", project], { env: process.env }).stdout.toString().includes("Low Mandatory");
  expect(isLow()).toBe(true);
  windowsSandbox({ home });
  for (let i = 0; i < 50 && isLow(); i++) await Bun.sleep(100);
  expect(isLow()).toBe(false);
}, 30_000);

onWindows("labels that could not be set are taken back, and the note of a project that is gone too", async () => {
  const { dir, home, project } = office();
  const notes = join(home, ".crew", "sandbox");
  mkdirSync(notes);
  const gone = join(dir, "gone");
  const name = createHash("sha256").update(gone.toLowerCase()).digest("hex").slice(0, 16);
  writeFileSync(join(notes, `${name}.json`), JSON.stringify({ root: gone, pid: 999_999_999 }));
  const sandbox = windowsSandbox({ home })!;
  await expect(sandbox.run("echo x", { cwd: join(dir, "nowhere"), timeoutMs: 5000 })).rejects.toThrow("cannot label");
  for (let i = 0; i < 50 && readdirSync(notes).length; i++) await Bun.sleep(100);
  expect(readdirSync(notes)).toEqual([]);
  expect((await sandbox.run("echo fine", { cwd: project, timeoutMs: 20_000 })).stdout.trim()).toBe("fine");
}, 30_000);

onWindows("a command that takes too long ends with all that it started, and others go on", async () => {
  const { project, home } = office();
  const sandbox = windowsSandbox({ home })!;
  const late = `${process.execPath} -e "setTimeout(()=>require('fs').writeFileSync('late.txt','x'),2500)"`;
  const [slow, quick] = await Promise.all([
    sandbox.run(`start /b ${late} & ping -n 20 127.0.0.1 >nul`, { cwd: project, timeoutMs: 1000 }),
    sandbox.run("echo quick", { cwd: project, timeoutMs: 20_000 }),
  ]);
  expect([slow.timedOut, quick.stdout.trim()]).toEqual([true, "quick"]);
  await Bun.sleep(2500);
  expect(existsSync(join(project, "late.txt"))).toBe(false);
}, 30_000);
