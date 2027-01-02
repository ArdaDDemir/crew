/** Commands that can write only in the project, and cannot read Crew's keys (ADR-0086). Windows only, so far. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, isAbsolute } from "node:path";
import { runProgram, type ShellResult } from "./shell";
import { SANDBOX_CALL, SANDBOX_FAILED, type Label, type SandboxCall } from "./win-sandbox";

export type Sandbox = { run(command: string, opts: { cwd: string; timeoutMs: number }): Promise<ShellResult> };

/**
 * Bun links the packages of a workspace to folders that do not exist yet. Windows forbids that in the sandbox,
 * and an install that stops in the middle leaves `node_modules` broken.
 */
export function cannotRun(command: string, root: string): string | undefined {
  if (!/\bbun\s+(i|install|ci|add|a|remove|rm|update)\b/i.test(command)) return undefined;
  try {
    const { workspaces } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { workspaces?: unknown };
    return workspaces ? "Not started: Bun cannot install the packages of a workspace in the sandbox. outside: true asks the owner to run it without." : undefined;
  } catch {
    return undefined;
  }
}

/** They start a program later, outside the sandbox, or say what the people may do. */
const KEPT = [
  ".crew",
  ".git/config",
  ".git/hooks",
  ".github/workflows",
  ".husky",
  ".vscode",
  ".idea",
  ".claude",
  ".cursor",
  ".opencode",
  ".codex",
  ".grok",
  ".mcp.json",
  "opencode.json",
  "opencode.jsonc",
];
/** Keys, and everyone's private messages. */
const CLOSED = ["config.json", "mcp.json", "discord.json", "humans.json", "logs"].map((name) => join(".crew", name));

/** The labels stay for a moment, because a job has more than one command and a large project takes seconds. */
const IDLE_MS = 20_000;

const inside = (folder: string, path: string) => {
  const way = relative(folder, path);
  return !way.startsWith("..") && !isAbsolute(way);
};

/** The same program as this one: the source with Bun, or crew-server.exe. Never started in the project (ADR-0083). */
function helper(call: SandboxCall): { file: string; args: string[]; cwd: string } {
  const source = join(import.meta.dir, "win-sandbox.ts");
  const args = [...(existsSync(source) ? [source] : []), SANDBOX_CALL, JSON.stringify(call)];
  return { file: process.execPath, args, cwd: dirname(process.execPath) };
}

export function windowsSandbox({ home }: { home: string }): Sandbox | undefined {
  if (process.platform !== "win32") return undefined;
  const notes = join(home, ".crew", "sandbox");
  /** The projects that have the low level right now. */
  const open = new Map<string, { users: number; ready: Promise<void>; timer?: ReturnType<typeof setTimeout> }>();
  const raising = new Map<string, Promise<void>>();

  const idOf = (root: string) => createHash("sha256").update(root.toLowerCase()).digest("hex").slice(0, 16);
  const noteOf = (root: string) => join(notes, `${idOf(root)}.json`);
  /** Temporary files and downloads of the commands. What they leave there is not used by your own programs. */
  const tempOf = (root: string) => join(home, "AppData", "LocalLow", "Crew", idOf(root));

  const label = async (paths: [string, Label][]) => {
    const { file, args, cwd } = helper({ do: "label", paths });
    const { code, stderr } = await runProgram(file, args, { cwd, timeoutMs: 120_000 });
    if (code) throw new Error(stderr.trim() || "sandbox: the labels took too long");
  };

  const lower = async (root: string) => {
    await raising.get(root);
    if (inside(root, home)) throw new Error("sandbox: this project has your home folder in it, so a command could write anywhere. Work in a smaller folder, or use outside: true, which asks the owner");
    const temp = tempOf(root);
    for (const dir of [notes, temp]) mkdirSync(dir, { recursive: true });
    writeFileSync(noteOf(root), JSON.stringify({ root, pid: process.pid }));
    const here = (names: string[], name: Label) =>
      names.map((file) => join(root, file)).filter((path) => existsSync(path)).map((path): [string, Label] => [path, name]);
    await label([[join(home, ".crew"), "closed"], ...here(KEPT, "read-only"), ...here(CLOSED, "closed"), [temp, "low"], [root, "low"]]);
  };

  const raiseCall = (root: string) => helper({ do: "label", paths: [[root, "read-only"]] });
  const raised = (root: string) => rmSync(noteOf(root), { force: true });
  const raise = (root: string) => {
    open.delete(root);
    const { file, args, cwd } = raiseCall(root);
    const done = runProgram(file, args, { cwd, timeoutMs: 120_000 }).then(({ code }) => {
      raising.delete(root);
      if (!code || !existsSync(root)) raised(root);
    });
    raising.set(root, done);
  };

  /** Your own programs in the project would run at the low level too, so the labels never stay for long. */
  const raiseAll = () => {
    for (const root of [...open.keys(), ...raising.keys()]) {
      const { file, args, cwd } = raiseCall(root);
      if (spawnSync(file, args, { cwd, windowsHide: true, env: process.env }).status === 0) raised(root);
    }
  };
  let leaving = false;
  // a Crew that was ended from outside could not do that
  for (const name of existsSync(notes) ? readdirSync(notes) : []) {
    try {
      const { root, pid } = JSON.parse(readFileSync(join(notes, name), "utf8")) as { root: string; pid: number };
      if (!isRunning(pid)) raise(root);
    } catch {
      /* not ours */
    }
  }

  return {
    async run(command, { cwd, timeoutMs }) {
      const root = resolve(cwd);
      if (!leaving) process.on("exit", raiseAll);
      leaving = true;
      let entry = open.get(root);
      if (!entry) {
        entry = { users: 0, ready: lower(root) };
        open.set(root, entry);
        // some files may have their label already. The next command tries again
        entry.ready.catch(() => raise(root));
      }
      clearTimeout(entry.timer);
      entry.users += 1;
      try {
        await entry.ready;
        const keep = KEPT.map((name) => join(root, name)).filter((path) => existsSync(path));
        const call = helper({ do: "run", command, cwd: root, keep });
        const temp = tempOf(root);
        const env = {
          ...process.env,
          TEMP: temp,
          TMP: temp,
          npm_config_cache: join(temp, "npm"),
          BUN_INSTALL_CACHE_DIR: join(temp, "bun"),
          PIP_CACHE_DIR: join(temp, "pip"),
          YARN_CACHE_FOLDER: join(temp, "yarn"),
        };
        const result = await runProgram(call.file, call.args, { cwd: call.cwd, timeoutMs, env });
        if (result.code === SANDBOX_FAILED) throw new Error(result.stderr.trim());
        return result;
      } finally {
        entry.users -= 1;
        if (!entry.users && open.get(root) === entry) entry.timer = setTimeout(() => raise(root), IDLE_MS).unref();
      }
    },
  };
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
