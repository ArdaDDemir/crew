import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Tool } from "@crew/core";
import { MemoryBrowser, nativeTools, shellLockPath } from "./tools";

type ToolName =
  | "read"
  | "apply_patch"
  | "list_dir"
  | "shell"
  | `browser_${"open" | "snapshot" | "click" | "type" | "screenshot"}`;

function toolset(opts?: Parameters<typeof nativeTools>[0]) {
  return Object.fromEntries(nativeTools(opts).map((t) => [t.name, t])) as Record<ToolName, Tool>;
}

async function tmp() {
  const root = await mkdtemp(join(tmpdir(), "crew-tools-"));
  const tools = toolset();
  return { root, tools };
}

test("read returns file contents", async () => {
  const { root, tools } = await tmp();
  await writeFile(join(root, "a.txt"), "hello");
  expect(await tools.read.execute({ path: "a.txt" }, { workspaceRoot: root })).toBe(
    "hello",
  );
});

test("apply_patch replaces old_text", async () => {
  const { root, tools } = await tmp();
  await writeFile(join(root, "a.txt"), "hello world");
  await tools.apply_patch.execute(
    { path: "a.txt", old_text: "hello", new_text: "hi" },
    { workspaceRoot: root },
  );
  expect(await readFile(join(root, "a.txt"), "utf8")).toBe("hi world");
});

test("apply_patch fails when old_text is missing", async () => {
  const { root, tools } = await tmp();
  await writeFile(join(root, "a.txt"), "abc");
  await expect(
    tools.apply_patch.execute(
      { path: "a.txt", old_text: "nope", new_text: "x" },
      { workspaceRoot: root },
    ),
  ).rejects.toThrow("old_text not found");
});

test("empty old_text does not clobber an existing file", async () => {
  const { root, tools } = await tmp();
  await writeFile(join(root, "a.txt"), "keep me");
  await expect(
    tools.apply_patch.execute(
      { path: "a.txt", old_text: "", new_text: "wipe" },
      { workspaceRoot: root },
    ),
  ).rejects.toThrow("file exists");
  expect(await readFile(join(root, "a.txt"), "utf8")).toBe("keep me");
});

test("list_dir lists files", async () => {
  const { root, tools } = await tmp();
  await writeFile(join(root, "a.txt"), "x");
  const out = await tools.list_dir.execute({ path: "." }, { workspaceRoot: root });
  expect(out).toContain("a.txt");
});

test("list_dir skips .crew .git .ssh .env and .env.*", async () => {
  const { root, tools } = await tmp();
  await writeFile(join(root, "a.txt"), "x");
  await writeFile(join(root, ".env"), "SECRET=1");
  await writeFile(join(root, ".env.local"), "SECRET=2");
  await mkdir(join(root, ".crew"));
  await mkdir(join(root, ".git"));
  await mkdir(join(root, ".ssh"));
  const out = await tools.list_dir.execute({ path: "." }, { workspaceRoot: root });
  expect(out).toContain("a.txt");
  expect(out).not.toContain(".crew");
  expect(out).not.toContain(".git");
  expect(out).not.toContain(".ssh");
  expect(out).not.toContain(".env");
});

test("shellLockPath locks redirects and git, not bun test", async () => {
  const root = join(tmpdir(), "crew-lock");
  expect(shellLockPath("echo hi > src/a.ts", root)).toBe(resolve(root, "src/a.ts"));
  expect(shellLockPath("git commit -m ok", root)).toBe(resolve(root, ".git"));
  expect(shellLockPath("bun test", root)).toBeUndefined();
  // discarding output is not writing a shared file
  expect(shellLockPath("bun test >NUL", root)).toBeUndefined();
  expect(shellLockPath("bun test > /dev/null 2>&1", root)).toBeUndefined();
});

test("apply_patch old_text miss tells the model to re-read", async () => {
  const { root, tools } = await tmp();
  await writeFile(join(root, "a.txt"), "abc");
  await expect(
    tools.apply_patch.execute(
      { path: "a.txt", old_text: "nope", new_text: "x" },
      { workspaceRoot: root },
    ),
  ).rejects.toThrow(/old_text not found.*re-read/i);
});

test("apply_patch old_text miss includes a current-file excerpt", async () => {
  const { root, tools } = await tmp();
  await writeFile(join(root, "a.txt"), "hero copy here");
  await expect(
    tools.apply_patch.execute(
      { path: "a.txt", old_text: "nope", new_text: "x" },
      { workspaceRoot: root },
    ),
  ).rejects.toThrow(/Current file:[\s\S]*hero copy here/);
});

test("apply_patch duplicate old_text tells the model to pass a unique hunk", async () => {
  const { root, tools } = await tmp();
  await writeFile(join(root, "a.txt"), "aa aa");
  await expect(
    tools.apply_patch.execute(
      { path: "a.txt", old_text: "aa", new_text: "bb" },
      { workspaceRoot: root },
    ),
  ).rejects.toThrow(/matched more than once.*unique/i);
});

test("shell timeout reports timed out after the deadline", async () => {
  const root = await mkdtemp(join(tmpdir(), "crew-tools-"));
  const tools = toolset({ shellTimeoutMs: 80 });
  const hang = process.platform === "win32" ? 'powershell -Command "Start-Sleep -Seconds 5"' : "sleep 5";
  const out = await tools.shell.execute({ command: hang }, { workspaceRoot: root });
  expect(out.toLowerCase()).toMatch(/timed out/);
  expect(out).toContain("80");
}, 3000);

test("shell runs a command in the workspace", async () => {
  const { root, tools } = await tmp();
  const out = await tools.shell.execute(
    { command: "echo crew-ok" },
    { workspaceRoot: root },
  );
  expect(out).toContain("crew-ok");
});

test("apply_patch writes $ sequences literally", async () => {
  const { root, tools } = await tmp();
  await writeFile(join(root, "a.ts"), "const price = OLD;");
  const next = "'$$' + s.replace(/x/, '$&') + `$1`";
  await tools.apply_patch.execute(
    { path: "a.ts", old_text: "OLD", new_text: next },
    { workspaceRoot: root },
  );
  expect(await readFile(join(root, "a.ts"), "utf8")).toBe(`const price = ${next};`);
});

test("shell does not block the event loop, so two bots can run programs at once", async () => {
  const { root, tools } = await tmp();
  const wait = process.platform === "win32" ? "ping -n 2 127.0.0.1" : "sleep 1";
  let ticks = 0;
  const timer = setInterval(() => (ticks += 1), 50);
  const started = performance.now();
  const outs = await Promise.all(
    [1, 2].map(() => tools.shell.execute({ command: wait }, { workspaceRoot: root })),
  );
  clearInterval(timer);
  expect(outs.every((out) => out.startsWith("exit 0"))).toBe(true);
  expect(ticks).toBeGreaterThan(5);
  expect(performance.now() - started).toBeLessThan(1900);
}, 10_000);

test("shell reports a non-zero exit with stderr", async () => {
  const { root, tools } = await tmp();
  const out = await tools.shell.execute(
    { command: "echo broken 1>&2 && exit 3" },
    { workspaceRoot: root },
  );
  expect(out).toStartWith("exit 3");
  expect(out).toContain("broken");
});

test("browser tools open snapshot click type on a memory page and deny file urls", async () => {
  const root = await mkdtemp(join(tmpdir(), "crew-tools-"));
  const browser = new MemoryBrowser();
  browser.seed("https://example.test/pricing", {
    title: "Pricing",
    nodes: [
      { ref: "e1", role: "link", name: "Pro plan", href: "https://example.test/pro" },
      { ref: "e2", role: "textbox", name: "Search" },
    ],
  });
  const tools = toolset({ browser });
  const opened = await tools.browser_open.execute(
    { url: "https://example.test/pricing" },
    { workspaceRoot: root },
  );
  expect(opened).toContain("Pricing");
  const snap = await tools.browser_snapshot.execute({}, { workspaceRoot: root });
  expect(snap).toContain("e1");
  expect(snap).toContain("Pro plan");
  await tools.browser_type.execute(
    { ref: "e2", text: "crew" },
    { workspaceRoot: root },
  );
  expect(await tools.browser_snapshot.execute({}, { workspaceRoot: root })).toContain("crew");
  const clicked = await tools.browser_click.execute({ ref: "e1" }, { workspaceRoot: root });
  expect(clicked).toContain("https://example.test/pro");
  await expect(
    tools.browser_open.execute({ url: "file:///C:/Windows" }, { workspaceRoot: root }),
  ).rejects.toThrow(/denied/i);
  const shot = await tools.browser_screenshot.execute({}, { workspaceRoot: root });
  expect(shot).toMatch(/browser[/\\]shots[/\\]/);
});

test("Crew's source brings the browser package", async () => {
  const pw = await import(join(import.meta.dir, "..", "node_modules", "playwright", "index.mjs"));
  expect(pw.chromium).toBeDefined();
});


test("a hint about the sandbox comes only with a command that failed", async () => {
  const root = await mkdtemp(join(tmpdir(), "crew-tools-"));
  const told = async (code: number, stdout: string, wantedNetwork = false) => {
    const sandbox = { note: "", run: async () => ({ code, stdout, stderr: "", timedOut: false, wantedNetwork }) };
    const out = await toolset({ sandbox }).shell.execute({ command: "x" }, { workspaceRoot: root });
    return out.match(/(network|outside): true/)?.[1];
  };
  expect(await told(0, "(pass) .env is denied")).toBeUndefined();
  expect(await told(1, "Access is denied.")).toBe("outside");
  expect(await told(128, "error: could not write config file .git/config: Device or resource busy")).toBe("outside");
  expect(await told(0, "nothing", true)).toBe("network"); // a script can go on without it
});
