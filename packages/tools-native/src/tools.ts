import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isDeniedPath, placeOf, type Tool } from "@crew/core";
import { browserTools, type BrowserDriver } from "./browser";
import { realPlace } from "./place";
import type { Sandbox, SandboxResult } from "./sandbox-rules";
import { runShell } from "./shell";
export { realPlace } from "./place";
export { commandSandbox, NO_SANDBOX } from "./sandbox";
export type { Sandbox } from "./sandbox-rules";
export { SANDBOX_CALL, sandboxMain } from "./win-sandbox";
export { MemoryBrowser, browserTools, type BrowserDriver, type A11yNode } from "./browser";
export { lazyPlaywrightBrowser } from "./playwright-browser";

const fileLocks = new Map<string, Promise<void>>();

async function withFileLock<T>(path: string, fn: () => T | Promise<T>): Promise<T> {
  const prev = fileLocks.get(path) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((r) => {
    release = r;
  });
  fileLocks.set(path, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

export function shellLockPath(command: string, root: string): string | undefined {
  const cmd = String(command ?? "").trim();
  if (/(^|[;&|]\s*)git\b/i.test(cmd)) return resolve(root, ".git");
  const m = cmd.match(/>>?\s*(?:"([^"]+)"|'([^']+)'|(\S+))/);
  if (!m) return undefined;
  const rel = (m[1] || m[2] || m[3] || "").trim();
  if (!rel || rel.startsWith("&") || /^(nul|\/dev\/null)$/i.test(rel)) return undefined;
  return resolve(root, rel);
}

function fileAt(args: Record<string, unknown>, root: string): string {
  if (typeof args.path !== "string" || !args.path) throw new Error("path is required");
  return realPlace(root, args.path);
}

function folderAt(args: Record<string, unknown>, root: string): string {
  return realPlace(root, typeof args.path === "string" && args.path ? args.path : ".");
}

function fileExcerpt(body: string): string {
  const one = body.replace(/\r\n/g, "\n");
  if (one.length <= 400) return one;
  return `${one.slice(0, 397)}...`;
}

const SANDBOX_RULES =
  " It runs in a sandbox without a network: it can write only in this folder, and not to what starts programs later, such as .git/hooks. A command that downloads or sends something needs network: true. One that needs more than this folder needs outside: true. Both ask the owner, so use them only for commands that need them. ";

const DENIED = /denied|EPERM|EACCES|not permitted|read-only file system|EROFS|resource busy|0xC0000022|Win32 error 5\b/i;

export function nativeTools(opts?: { shellTimeoutMs?: number; browser?: BrowserDriver; sandbox?: Sandbox }): Tool[] {
  const shellTimeoutMs = opts?.shellTimeoutMs ?? 30_000;
  const tools: Tool[] = [
    {
      name: "read",
      description: "Read a UTF-8 text file relative to the workspace",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
      },
      target: fileAt,
      async execute(args, ctx) {
        return readFileSync(ctx.target ?? fileAt(args, ctx.workspaceRoot), "utf8");
      },
    },
    {
      name: "apply_patch",
      description:
        "Replace old_text with new_text in a workspace file. old_text must match uniquely.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          old_text: { type: "string" },
          new_text: { type: "string" },
        },
        required: ["path", "old_text", "new_text"],
      },
      target: fileAt,
      async execute(args, ctx) {
        const path = ctx.target ?? fileAt(args, ctx.workspaceRoot);
        return withFileLock(path, () => {
          const oldText = String(args.old_text ?? "");
          const newText = String(args.new_text ?? "");
          let body = "";
          try {
            body = readFileSync(path, "utf8");
          } catch {
            if (oldText !== "") throw new Error(`file not found: ${args.path}`);
            mkdirSync(dirname(path), { recursive: true });
            writeFileSync(path, newText, "utf8");
            return `created ${args.path}`;
          }
          if (oldText === "") {
            throw new Error(
              `file exists: ${args.path} — pass old_text to replace, or pick a new path`,
            );
          }
          const first = body.indexOf(oldText);
          if (first === -1) {
            throw new Error(
              `old_text not found — re-read the file. Current file:\n${fileExcerpt(body)}`,
            );
          }
          if (body.indexOf(oldText, first + 1) !== -1) {
            throw new Error(
              "old_text matched more than once — re-read the file and pass a unique hunk",
            );
          }
          // a replacer function: as a string, `$&` and `$$` in code would be expanded
          writeFileSync(path, body.replace(oldText, () => newText), "utf8");
          ctx.onPatched?.(placeOf(body, first, oldText.length));
          return `patched ${args.path}`;
        });
      },
    },
    {
      name: "list_dir",
      description: "List files in a workspace folder. Use this instead of shell ls.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Folder relative to workspace, or empty for root" } },
      },
      target: folderAt,
      async execute(args, ctx) {
        const dir = ctx.target ?? folderAt(args, ctx.workspaceRoot);
        const names = readdirSync(dir).filter(
          (name) => name !== ".crew" && name !== ".git" && !isDeniedPath(join(dir, name)),
        );
        return names.join("\n") || "(empty)";
      },
    },
    {
      name: "shell",
      description:
        "Run a program (tests, npm, build). Do NOT use for writing files or listing — use apply_patch and list_dir. A script of this folder needs ./ in front of its name, on Windows .\\." +
        (opts?.sandbox ? SANDBOX_RULES + opts.sandbox.note : ""),
      parameters: {
        type: "object",
        properties: {
          command: { type: "string" },
          ...(opts?.sandbox
            ? {
                network: { type: "boolean", description: "Let it use the network. The owner is asked." },
                outside: { type: "boolean", description: "Run it outside the sandbox. The owner is asked." },
              }
            : {}),
        },
        required: ["command"],
      },
      async execute(args, ctx) {
        const command = String(args.command ?? "").trim();
        if (!command) throw new Error("command is required");
        const sandbox = ctx.outside ? undefined : opts?.sandbox;
        const stop = sandbox?.refuses?.(command, ctx.workspaceRoot);
        if (stop) return stop;
        const run = async () => {
          const at = { cwd: ctx.workspaceRoot, timeoutMs: shellTimeoutMs };
          const ran: SandboxResult = await (sandbox ? sandbox.run(command, { ...at, network: ctx.network }) : runShell(command, at));
          const said = ran.stdout + ran.stderr;
          const report = ran.timedOut
            ? `timed out after ${shellTimeoutMs}ms: ${command}`
            : [`exit ${ran.code}`, ran.stdout, ran.stderr].filter(Boolean).join("\n").slice(0, 8000);
          if (!sandbox) return report;
          if (ran.wantedNetwork) {
            return `${report}\nThe network is off for this command. network: true asks the owner to allow it.`;
          }
          return ran.code && DENIED.test(said)
            ? `${report}\nThe sandbox may be the reason. outside: true asks the owner to run this command without it.`
            : report;
        };
        const lock = shellLockPath(command, ctx.workspaceRoot);
        return lock ? withFileLock(lock, run) : run();
      },
    },
  ];
  if (opts?.browser) tools.push(...browserTools(opts.browser));
  return tools;
}
