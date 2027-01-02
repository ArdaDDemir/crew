/**
 * What Git starts by itself in a folder, also for a plain `git status` (ADR-0085). A clone never brings any
 * of it. A folder from a zip, a stick, or a shared drive can. Git reads its own settings here, so this list
 * cannot differ from what it does.
 */
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** How the name of a setting ends that holds a command, such as `core.sshCommand` and `filter.lfs.clean`. */
const COMMAND =
  /(command|cmd|program|helper|editor|pager|askpass|gitproxy|driver|textconv|clean|smudge|process|external|hook|hookspath|fsmonitor|difffilter|httpd|uploadpack|receivepack|vcs)$/i;
/** More settings, addresses that may be commands, and programs of Git LFS. */
const MORE = /^(include|includeif|protocol|lfs\.customtransfer)\./i;
const NO_PROGRAM = /^(|true|false|yes|no|on|off|\d+)$/i;

function git(cwd: string, ...args: string[]): string {
  try {
    // Git hides the settings of a folder that belongs to someone else. To read them starts nothing.
    const command = ["git", "-c", "safe.directory=*", ...args];
    const { exitCode, stdout } = Bun.spawnSync(command, { cwd, env: process.env, stderr: "ignore", timeout: 5000 });
    return exitCode === 0 ? stdout.toString() : "";
  } catch {
    return ""; // without Git nothing starts
  }
}

/** Git looks in the folders above too, and takes a folder that looks like the inside of a `.git`. */
function inRepository(cwd: string): boolean {
  for (let at = resolve(cwd); ; at = dirname(at)) {
    if (existsSync(join(at, ".git")) || existsSync(join(at, "HEAD"))) return true;
    if (at === dirname(at)) return false;
  }
}

function hooks(cwd: string): string[] {
  const dir = git(cwd, "rev-parse", "--git-common-dir").replace(/\r?\n$/, "");
  try {
    return dir ? readdirSync(resolve(cwd, dir, "hooks")).filter((name) => !name.endsWith(".sample")) : [];
  } catch {
    return []; // no such folder
  }
}

export function gitPrograms(cwd: string): string[] {
  if (!inRepository(cwd)) return [];
  const found = hooks(cwd).map((name) => `hooks/${name}`);
  // scope, NUL, name, line feed, value, NUL
  const words = git(cwd, "config", "--list", "--show-scope", "-z").split("\0");
  for (let i = 0; i + 1 < words.length; i += 2) {
    if (words[i] !== "local" && words[i] !== "worktree") continue; // your own settings
    const [, name = "", value = "true"] = /^([^\n]*)(?:\n([^]*))?$/.exec(words[i + 1]!) ?? [];
    const starts = (COMMAND.test(name) && !NO_PROGRAM.test(value)) || MORE.test(name) || /^(!|ext::)/.test(value);
    if (starts) found.push(`${name} = ${value}`);
  }
  return found;
}
