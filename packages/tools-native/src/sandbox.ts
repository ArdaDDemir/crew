/** Commands that can write only in the project, and cannot read Crew's keys: the one for this system (ADR-0086, ADR-0087). */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { linuxSandbox } from "./linux-sandbox";
import { networkOff } from "./network-off";
import { cachesIn, checkRoot, closedIn, idOf, keptIn, type Sandbox } from "./sandbox-rules";
import { runProgram } from "./shell";
import { SANDBOX_CALL, SANDBOX_FAILED, type Label, type SandboxCall } from "./win-sandbox";

export const NO_SANDBOX =
  process.platform === "linux"
    ? "Commands run without a sandbox, because bubblewrap is missing or may not work here. See docs/wiki/Permissions.md"
    : "Commands run without a sandbox: there is none for this system yet.";

/** Nothing on a system without one: macOS, and a Linux without bubblewrap. */
export function commandSandbox(at: { home: string }): Sandbox | undefined {
  return process.platform === "win32" ? windowsSandbox(at) : linuxSandbox(at);
}

/**
 * Bun links the packages of a workspace to folders that do not exist yet. Windows forbids that in the sandbox,
 * and an install that stops in the middle leaves `node_modules` broken.
 */
function cannotRun(command: string, root: string): string | undefined {
  if (!/\bbun\s+(i|install|ci|add|a|remove|rm|update)\b/i.test(command)) return undefined;
  try {
    const { workspaces } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { workspaces?: unknown };
    return workspaces ? "Not started: Bun cannot install the packages of a workspace in the sandbox. outside: true asks the owner to run it without." : undefined;
  } catch {
    return undefined;
  }
}

/** The labels stay for a moment, because a job has more than one command and a large project takes seconds. */
const IDLE_MS = 20_000;

/** The same program as this one: the source with Bun, or crew-server.exe. Never started in the project (ADR-0083). */
function helper(call: SandboxCall): { file: string; args: string[]; cwd: string } {
  const source = join(import.meta.dir, "win-sandbox.ts");
  const args = [...(existsSync(source) ? [source] : []), SANDBOX_CALL, JSON.stringify(call)];
  return { file: process.execPath, args, cwd: dirname(process.execPath) };
}

function windowsSandbox({ home }: { home: string }): Sandbox {
  const notes = join(home, ".crew", "sandbox");
  /** The projects that have the low level right now. */
  const open = new Map<string, { users: number; ready: Promise<void>; timer?: ReturnType<typeof setTimeout> }>();
  const raising = new Map<string, Promise<void>>();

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
    checkRoot(root, home);
    const temp = tempOf(root);
    for (const dir of [notes, temp]) mkdirSync(dir, { recursive: true });
    writeFileSync(noteOf(root), JSON.stringify({ root, pid: process.pid }));
    const here = (names: string[], name: Label) => names.map((file): [string, Label] => [join(root, file), name]);
    await label([
      [join(home, ".crew"), "closed"],
      ...here(keptIn(root), "read-only"),
      ...here(closedIn(root), "closed"),
      [temp, "low"],
      [root, "low"],
    ]);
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
    note: "Git Bash and hooks of Git that are scripts do not run in it.",
    refuses: cannotRun,
    async run(command, { cwd, timeoutMs, network = false }) {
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
      let off: Awaited<ReturnType<typeof networkOff>> | undefined;
      try {
        await entry.ready;
        if (!network) off = await networkOff();
        const keep = keptIn(root).map((name) => join(root, name));
        const call = helper({ do: "run", command, cwd: root, keep });
        const temp = tempOf(root);
        const env = { ...process.env, TEMP: temp, TMP: temp, ...cachesIn(temp), ...off?.env };
        const result = await runProgram(call.file, call.args, { cwd: call.cwd, timeoutMs, env });
        if (result.code === SANDBOX_FAILED) throw new Error(result.stderr.trim());
        return { ...result, wantedNetwork: off?.wanted() };
      } finally {
        off?.close();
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
